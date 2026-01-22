function GameManager(size, InputManager, Actuator, StorageManager) {
  this.size           = size; // Size of the grid
  this.inputManager   = new InputManager;
  this.storageManager = new StorageManager;
  this.actuator       = new Actuator;

  this.startTiles     = 2;
  this.playerType     = "llm"; // Default to LLM player
  this.llmModel       = ""; // Will be set from available models
  this.llmInterface   = null;
  this.gameStats      = new GameStats();
  this.moveCount      = 0;
  this.isGameOver     = false;
  this.hasWon         = false;
  this.chatMessages   = document.getElementById("chat-messages");
  this.aiThinking     = document.querySelector(".ai-thinking");
  this.thinkingContent = document.querySelector(".thinking-content");
  this.gameRunning    = false; // Track if game is running
  this.gamePaused     = false; // Track if game is paused

  this.inputManager.on("move", this.move.bind(this));
  this.inputManager.on("restart", this.restart.bind(this));
  this.inputManager.on("keepPlaying", this.keepPlaying.bind(this));
  this.inputManager.on("playerTypeChange", this.setPlayerType.bind(this));
  this.inputManager.on("modelChange", this.setLLMModel.bind(this));
  this.inputManager.on("toggleGame", this.toggleGame.bind(this));
  this.inputManager.on("giveUp", this.giveUp.bind(this));

  this.setup();
}

// Set up the game
GameManager.prototype.setup = function () {
  var previousState = this.storageManager.getGameState();

  // Reload the game from a previous game if present
  if (previousState) {
    this.grid        = new Grid(previousState.grid.size,
                                previousState.grid.cells); // Reload grid
    this.score       = previousState.score;
    this.over        = previousState.over;
    this.won         = previousState.won;
    this.keepPlaying = previousState.keepPlaying;
  } else {
    this.grid        = new Grid(this.size);
    this.score       = 0;
    this.over        = false;
    this.won         = false;
    this.keepPlaying = false;

    // Add the initial tiles
    this.addStartTiles();
  }

  // Initialize LLM interface if needed
  if (this.playerType === "llm" && !this.llmInterface) {
    // Use the global LLM interface if available
    if (window.llmInterface) {
      this.llmInterface = window.llmInterface;
    } else {
      this.llmInterface = new LLMInterface();
      window.llmInterface = this.llmInterface;
    }
    // Set model from interface after initialization
    if (this.llmInterface.model) {
      this.llmModel = this.llmInterface.model;
    }
  }

  // Reset move count and game state
  this.moveCount = 0;
  this.isGameOver = false;
  this.hasWon = false;
  this.gameRunning = false;
  this.gamePaused = false;
  
  // Update start button text
  const startButton = document.getElementById("start-game-button");
  if (startButton) {
    startButton.textContent = "Start Game";
    startButton.style.display = this.playerType === "llm" ? "inline-block" : "none";
  }
  
  // Hide give up button
  const giveUpButton = document.getElementById("give-up-button");
  if (giveUpButton) {
    giveUpButton.style.display = "none";
  }

  // Update the actuator
  this.actuate();

  // Update leaderboard UI
  this.gameStats.updateLeaderboardUI();

  // Clear chat messages
  if (this.chatMessages) {
    this.chatMessages.innerHTML = "";
    // Add initial message
    this.addChatMessage('system', 'Game started. Good luck!');
  }

  // Hide AI thinking area
  if (this.aiThinking) {
    this.aiThinking.style.display = "none";
  }
};

// Set up the initial tiles to start the game with
GameManager.prototype.addStartTiles = function () {
  for (var i = 0; i < this.startTiles; i++) {
    this.addRandomTile();
  }
};

// Adds a tile in a random position, 2 90% of the time, or a 4 10% of the time
GameManager.prototype.addRandomTile = function () {
  if (this.grid.cellsAvailable()) {
    var value = Math.random() < 0.9 ? 2 : 4;
    var tile = new Tile(this.grid.randomAvailableCell(), value);

    this.grid.insertTile(tile);
  }
};

// Sends the updated grid to the actuator
GameManager.prototype.actuate = function () {
  if (this.storageManager.getBestScore() < this.score) {
    this.storageManager.setBestScore(this.score);
  }

  // Clear the state when the game is over (game over only, not win)
  if (this.over) {
    this.storageManager.clearGameState();
  } else {
    this.storageManager.setGameState(this.serialize());
  }

  this.actuator.actuate(this.grid, {
    score:      this.score,
    over:       this.over,
    won:        this.won,
    bestScore:  this.storageManager.getBestScore(),
    terminated: this.isTerminated()
  });
};

// Represent the current game as an object
GameManager.prototype.serialize = function () {
  return {
    grid:        this.grid.serialize(),
    score:       this.score,
    over:        this.over,
    won:         this.won,
    keepPlaying: this.keepPlaying
  };
};

// Save all tile positions and remove merger info
GameManager.prototype.prepareTiles = function () {
  this.grid.eachCell(function (x, y, tile) {
    if (tile) {
      tile.mergedFrom = null;
      tile.savePosition();
    }
  });
};

// Move a tile and its representation
GameManager.prototype.moveTile = function (tile, cell) {
  this.grid.cells[tile.x][tile.y] = null;
  this.grid.cells[cell.x][cell.y] = tile;
  tile.updatePosition(cell);
};

// Move tiles on the grid in the specified direction
GameManager.prototype.move = function (direction) {
  // 0: up, 1: right, 2: down, 3: left
  var self = this;

  // Don't do anything if the game's over or not running (for AI)
  if (this.isTerminated()) return;
  if (this.playerType === "llm" && !this.gameRunning) return;

  var cell, tile;

  var vector     = this.getVector(direction);
  var traversals = this.buildTraversals(vector);
  var moved      = false;

  // Save the current tile positions and remove merger information
  this.prepareTiles();

  // Traverse the grid in the right direction and move tiles
  traversals.x.forEach(function (x) {
    traversals.y.forEach(function (y) {
      cell = { x: x, y: y };
      tile = self.grid.cellContent(cell);

      if (tile) {
        var positions = self.findFarthestPosition(cell, vector);
        var next      = self.grid.cellContent(positions.next);

        // Only one merger per row traversal?
        if (next && next.value === tile.value && !next.mergedFrom) {
          var merged = new Tile(positions.next, tile.value * 2);
          merged.mergedFrom = [tile, next];

          self.grid.insertTile(merged);
          self.grid.removeTile(tile);

          // Converge the two tiles' positions
          tile.updatePosition(positions.next);

          // Update the score
          self.score += merged.value;

          // The mighty 2048 tile
          if (merged.value === 2048) self.won = true;
        } else {
          self.moveTile(tile, positions.farthest);
        }

        if (!self.positionsEqual(cell, tile)) {
          moved = true; // The tile moved from its original cell!
        }
      }
    });
  });

  if (moved) {
    this.addRandomTile();
    this.moveCount++;

    // Log the board state for debugging (human player)
    // NOTE: Uncomment the line below to enable board state logging for debugging
    // if (this.playerType === "human") {
    //   this.logBoardState();
    // }

    // Log the action
    this.logAction(direction);

    if (!this.movesAvailable()) {
      this.over = true; // Game over!
      this.isGameOver = true;
      
      // Record game stats when game is over
      this.recordGameStats(false);
      
      // Disable continue and terminate buttons when game is over
      this.disableGameOverButtons();
    }

    this.actuate();

    // Check if player won
    if (this.won && !this.hasWon) {
      this.hasWon = true;
      
      // Record game stats when player wins
      this.recordGameStats(true);
    }

    // If AI player and game is running, make the next move after a delay
    if (this.playerType === "llm" && !this.isTerminated() && this.gameRunning && !this.gamePaused) {
      console.log(`[${Date.now()}] Scheduling next AI move after 100ms delay`);
      setTimeout(() => {
        console.log(`[${Date.now()}] Delay completed, calling makeAIMove`);
        this.makeAIMove();
      }, 100);
    }
  }
};

// Record game statistics
GameManager.prototype.recordGameStats = function(won, dnf = false) {
  if (this.gameStats) {
    this.gameStats.recordMatch(
      this.playerType,
      this.playerType === "llm" ? (this.llmModel || this.llmInterface?.model) : null,
      won,
      this.moveCount,
      this.score,
      0, // Duration not tracked for now
      dnf
    );
  }
};

// Add a message to the chat
GameManager.prototype.addChatMessage = function(type, content, model = null, thinking = null, extractionMethod = null) {
  if (!this.chatMessages) return;
  
  const messageElement = document.createElement('div');
  
  switch (type) {
    case 'system':
      messageElement.className = 'message system-message';
      
      // Add extraction method indicator for system messages too
      if (extractionMethod) {
        const extractionBadge = document.createElement('span');
        extractionBadge.className = `extraction-badge extraction-${extractionMethod.quality}`;
        const methodNames = {
          'exact': 'Perfect Match',
          'pattern': 'Pattern Match', 
          'last10': 'End Detection',
          'anywhere': 'Text Search',
          'fallback': 'Random Fallback'
        };
        extractionBadge.textContent = methodNames[extractionMethod.type] || extractionMethod.type;
        messageElement.appendChild(extractionBadge);
        messageElement.appendChild(document.createElement('br'));
      }
      
      messageElement.appendChild(document.createTextNode(content));
      break;
      
    case 'action':
      messageElement.className = 'message game-action';
      messageElement.textContent = content;
      break;
      
    case 'ai':
      messageElement.className = 'message ai-message';
      
      const header = document.createElement('div');
      header.className = 'message-header';
      header.textContent = model || 'AI';
      messageElement.appendChild(header);
      
      // Add extraction method indicator
      if (extractionMethod) {
        const extractionBadge = document.createElement('span');
        extractionBadge.className = `extraction-badge extraction-${extractionMethod.quality}`;
        const methodNames = {
          'exact': 'Perfect Match',
          'pattern': 'Pattern Match', 
          'last10': 'End Detection',
          'anywhere': 'Text Search',
          'fallback': 'Random Fallback'
        };
        extractionBadge.textContent = methodNames[extractionMethod.type] || extractionMethod.type;
        messageElement.appendChild(extractionBadge);
      }
      
      messageElement.appendChild(document.createTextNode(content));
      break;
      
    case 'thinking':
      messageElement.className = 'message thinking-message';
      
      const thinkHeader = document.createElement('div');
      thinkHeader.className = 'message-header';
      thinkHeader.textContent = `${model || 'AI'} Thinking`;
      messageElement.appendChild(thinkHeader);
      
      // Create toggle button
      const thinkingToggle = document.createElement('button');
      thinkingToggle.className = 'thinking-toggle';
      thinkingToggle.textContent = 'Show reasoning';
      messageElement.appendChild(thinkingToggle);
      
      // Create collapsible panel with thinking content
      const thinkingPanel = document.createElement('pre');
      thinkingPanel.className = 'thinking-content';
      thinkingPanel.style.display = 'none'; // Hidden by default
      thinkingPanel.textContent = thinking;
      messageElement.appendChild(thinkingPanel);
      
      // Add toggle functionality
      thinkingToggle.addEventListener('click', () => {
        if (thinkingPanel.style.display === 'none') {
          thinkingPanel.style.display = 'block';
          thinkingToggle.textContent = 'Hide reasoning';
        } else {
          thinkingPanel.style.display = 'none';
          thinkingToggle.textContent = 'Show reasoning';
        }
      });
      break;
  }
  
  this.chatMessages.appendChild(messageElement);
  this.chatMessages.scrollTop = this.chatMessages.scrollHeight;
};

// Log action to the chat
GameManager.prototype.logAction = function(direction) {
  if (!this.chatMessages) return;
  
  const directionEmojis = {
    0: "⬆️",
    1: "➡️",
    2: "⬇️",
    3: "⬅️",
    "up": "⬆️",
    "right": "➡️",
    "down": "⬇️",
    "left": "⬅️"
  };
  
  const dirEmoji = directionEmojis[direction] || direction;
  
  // Get the actual model name from the LLM interface if available
  let playerName;
  if (this.playerType === "human") {
    playerName = "Human";
  } else if (this.llmInterface && this.llmInterface.model) {
    playerName = this.llmInterface.model;
  } else if (this.llmModel) {
    playerName = this.llmModel;
  } else {
    playerName = "LLM";
  }
  
  this.addChatMessage('action', `Move ${this.moveCount}: ${playerName} moved ${dirEmoji}`);
};

// Setup game control buttons
GameManager.prototype.setupGameControlButton = function() {
  const startButton = document.getElementById("start-game-button");
  if (startButton) {
    startButton.addEventListener("click", () => {
      this.inputManager.emit("toggleGame");
    });
    
    // Initialize button text
    startButton.textContent = "Start Game";
  }
  
  const giveUpButton = document.getElementById("give-up-button");
  if (giveUpButton) {
    giveUpButton.addEventListener("click", () => {
      this.inputManager.emit("giveUp");
    });
  }
};

// Toggle game state (start/stop/continue)
GameManager.prototype.toggleGame = function() {
  const startButton = document.getElementById("start-game-button");
  const giveUpButton = document.getElementById("give-up-button");
  
  if (!this.gameRunning) {
    // Start the game
    this.gameRunning = true;
    this.gamePaused = false;
    
    if (startButton) {
      startButton.textContent = "Stop Game";
    }
    
    // Show give up button when game is running
    if (giveUpButton) {
      giveUpButton.style.display = "inline-block";
    }
    
    // If AI player, start making moves
    if (this.playerType === "llm") {
      // Initialize LLM interface if it doesn't exist
      if (!this.llmInterface) {
        // Use the global LLM interface if available
        if (window.llmInterface) {
          this.llmInterface = window.llmInterface;
        } else {
          this.llmInterface = new LLMInterface();
          window.llmInterface = this.llmInterface;
        }
        // Update model from interface
        if (this.llmInterface.model) {
          this.llmModel = this.llmInterface.model;
        }
      }
      
      // Make the first AI move
      this.makeAIMove();
    }
  } else if (!this.gamePaused) {
    // Pause the game
    this.gamePaused = true;
    this.gameRunning = false;
    
    if (startButton) {
      startButton.textContent = "Continue";
    }
  } else {
    // Resume the game
    this.gamePaused = false;
    this.gameRunning = true;
    
    if (startButton) {
      startButton.textContent = "Stop Game";
    }
    
    // If AI player, resume making moves
    if (this.playerType === "llm") {
      this.makeAIMove();
    }
  }
};

// Make an AI move using the LLM
GameManager.prototype.makeAIMove = async function() {
  const currentTime = Date.now();
  console.log(`[${currentTime}] Starting AI move, game state: running=${this.gameRunning}, paused=${this.gamePaused}, moveCount=${this.moveCount}`);
  
  if (this.isTerminated() || this.playerType !== "llm" || !this.gameRunning) {
    console.log(`[${currentTime}] Skipping AI move: terminated=${this.isTerminated()}, playerType=${this.playerType}, running=${this.gameRunning}`);
    return;
  }
  
  // Show thinking indicator
  if (this.aiThinking) {
    this.aiThinking.style.display = "block";
    this.thinkingContent.textContent = "AI is thinking...";
    
    // Show spinner
    const spinner = this.aiThinking.querySelector(".spinner");
    if (spinner) {
      spinner.style.display = "inline-block";
    }
  }
  
  let attempts = 0;
  const maxAttempts = 3;
  let invalidMoves = [];
  
  while (attempts < maxAttempts && this.gameRunning && !this.gamePaused) {
    try {
      // Get game state for the LLM
      const gameState = {
        grid: this.grid.serialize(),
        score: this.score,
        moveCount: this.moveCount
      };
      
      console.log(`[${Date.now()}] Requesting move from LLM for move #${this.moveCount}, attempt ${attempts + 1}`);
      // Get move from LLM
      const result = await this.llmInterface.getMove(gameState);
      console.log(`[${Date.now()}] Received move from LLM: ${result.move}, status: ${result.status}`);
      
      // Display thinking process if available (only on first attempt)
      if (attempts === 0 && (result.thinking || result.rawResponse)) {
        const thinkingContent = result.thinking || result.rawResponse || "";
        
        if (this.thinkingContent) {
          this.thinkingContent.textContent = thinkingContent;
        }
        
        // Add thinking to chat
        const modelName = this.llmInterface && this.llmInterface.model ? this.llmInterface.model : (this.llmModel || "Random");
        this.addChatMessage('thinking', '', modelName, thinkingContent);
      }
      
      // Convert direction string to number
      const directionMap = {
        "up": 0,
        "right": 1,
        "down": 2,
        "left": 3
      };
      
      const direction = directionMap[result.move];
      
      if (direction !== undefined && this.gameRunning && !this.gamePaused) {
        // Check if move is valid
        if (this.isValidMove(direction)) {
          console.log(`[${Date.now()}] Executing valid move: ${result.move} (${direction})`);
          // Log AI's decision with extraction method
          const modelName = this.llmInterface && this.llmInterface.model ? this.llmInterface.model : (this.llmModel || "Random");
          this.addChatMessage('ai', result.rawResponse || result.move, modelName, null, result.extractionMethod);
          this.move(direction);
          break; // Valid move found, exit loop
        } else {
          console.log(`[${Date.now()}] Invalid move: ${result.move} (${direction}), trying again`);
          invalidMoves.push(direction);
          attempts++;
        }
      } else {
        console.log(`[${Date.now()}] Invalid direction or game not running`);
        attempts++;
      }
    } catch (error) {
      console.error(`[${Date.now()}] Error making AI move:`, error);
      attempts++;
    }
  }
  
  // Hide spinner
  const spinner = this.aiThinking.querySelector(".spinner");
  if (spinner) {
    spinner.style.display = "none";
  }
  
  // If no valid move found after all attempts, make a random valid move
  if (attempts >= maxAttempts && this.gameRunning && !this.gamePaused) {
    console.log(`[${Date.now()}] No valid moves found after ${maxAttempts} attempts, using random fallback`);
    const validRandomMove = this.getValidRandomMove(invalidMoves);
    if (validRandomMove !== -1) {
      const directionNames = ["up", "right", "down", "left"];
      console.log(`[${Date.now()}] Making fallback random move: ${directionNames[validRandomMove]}`);
      this.addChatMessage('system', `⚠️ LLM provided ${invalidMoves.length} invalid moves. Using random fallback: ${directionNames[validRandomMove]}`, null, null, { type: 'fallback', quality: 'worst' });
      this.move(validRandomMove);
    } else {
      console.log(`[${Date.now()}] No valid moves available - game should end`);
    }
  }
};

// Get the vector representing the chosen direction
GameManager.prototype.getVector = function (direction) {
  // Vectors representing tile movement
  var map = {
    0: { x: 0,  y: -1 }, // Up
    1: { x: 1,  y: 0 },  // Right
    2: { x: 0,  y: 1 },  // Down
    3: { x: -1, y: 0 }   // Left
  };

  return map[direction];
};

// Build a list of positions to traverse in the right order
GameManager.prototype.buildTraversals = function (vector) {
  var traversals = { x: [], y: [] };

  for (var pos = 0; pos < this.size; pos++) {
    traversals.x.push(pos);
    traversals.y.push(pos);
  }

  // Always traverse from the farthest cell in the chosen direction
  if (vector.x === 1) traversals.x = traversals.x.reverse();
  if (vector.y === 1) traversals.y = traversals.y.reverse();

  return traversals;
};

GameManager.prototype.findFarthestPosition = function (cell, vector) {
  var previous;

  // Progress towards the vector direction until an obstacle is found
  do {
    previous = cell;
    cell     = { x: previous.x + vector.x, y: previous.y + vector.y };
  } while (this.grid.withinBounds(cell) &&
           this.grid.cellAvailable(cell));

  return {
    farthest: previous,
    next: cell // Used to check if a merge is required
  };
};

GameManager.prototype.movesAvailable = function () {
  return this.grid.cellsAvailable() || this.tileMatchesAvailable();
};

// Check for available matches between tiles (more expensive check)
GameManager.prototype.tileMatchesAvailable = function () {
  var self = this;

  var tile;

  for (var x = 0; x < this.size; x++) {
    for (var y = 0; y < this.size; y++) {
      tile = this.grid.cellContent({ x: x, y: y });

      if (tile) {
        for (var direction = 0; direction < 4; direction++) {
          var vector = self.getVector(direction);
          var cell   = { x: x + vector.x, y: y + vector.y };

          var other  = self.grid.cellContent(cell);

          if (other && other.value === tile.value) {
            return true; // These two tiles can be merged
          }
        }
      }
    }
  }

  return false;
};

GameManager.prototype.positionsEqual = function (first, second) {
  return first.x === second.x && first.y === second.y;
};

// Set player type (human or llm)
GameManager.prototype.setPlayerType = function (playerType) {
  if (this.playerType !== playerType) {
    this.playerType = playerType;
    
    // Initialize LLM interface if needed
    if (playerType === "llm" && !this.llmInterface) {
      // Use the global LLM interface if available
      if (window.llmInterface) {
        this.llmInterface = window.llmInterface;
      } else {
        this.llmInterface = new LLMInterface();
        window.llmInterface = this.llmInterface;
      }
      // Update model from interface
      if (this.llmInterface.model) {
        this.llmModel = this.llmInterface.model;
      }
    }
    
    // Show/hide start button and model selection based on player type
    const startButton = document.getElementById("start-game-button");
    const modelSelection = document.querySelector(".model-selection");
    
    if (startButton) {
      startButton.style.display = playerType === "llm" ? "inline-block" : "none";
    }
    
    if (modelSelection) {
      modelSelection.style.display = playerType === "llm" ? "block" : "none";
    }
    
    // Restart the game
    this.restart();
  }
};

// Set LLM model
GameManager.prototype.setLLMModel = function (model) {
  this.llmModel = model;
  
  // Update LLM interface if it exists
  if (this.llmInterface) {
    this.llmInterface.model = model;
    this.llmInterface.supportsThinking = true;
  }
};

// Restart the game
GameManager.prototype.restart = function () {
  // Re-enable buttons when restarting
  this.enableGameButtons();
  
  this.storageManager.clearGameState();
  this.actuator.continueGame(); // Clear the game won/lost message
  this.setup();
};

// Re-enable game buttons
GameManager.prototype.enableGameButtons = function() {
  const startButton = document.getElementById("start-game-button");
  const giveUpButton = document.getElementById("give-up-button");
  
  if (startButton) {
    startButton.style.opacity = "1";
    startButton.style.pointerEvents = "auto";
    startButton.style.cursor = "pointer";
  }
  
  if (giveUpButton) {
    giveUpButton.style.opacity = "1";
    giveUpButton.style.pointerEvents = "auto";
    giveUpButton.style.cursor = "pointer";
  }
};

// Keep playing after winning
GameManager.prototype.keepPlaying = function () {
  this.keepPlaying = true;
  this.actuator.continueGame(); // Clear the game won/lost message
};

// Give up the current game
GameManager.prototype.giveUp = function() {
  if (!this.gameRunning) return;
  
  // Record game as DNF
  this.recordGameStats(false, true);
  
  // Add message to chat
  this.addChatMessage('system', 'Game abandoned. Recorded as DNF (Did Not Finish).');
  
  // Stop the game completely
  this.gameRunning = false;
  this.gamePaused = false;
  this.over = true;
  this.isGameOver = true;
  
  // Update UI
  const startButton = document.getElementById("start-game-button");
  if (startButton) {
    startButton.textContent = "Start Game";
  }
  
  // Hide give up button
  const giveUpButton = document.getElementById("give-up-button");
  if (giveUpButton) {
    giveUpButton.style.display = "none";
  }
  
  // Clear game state
  this.storageManager.clearGameState();
  
  // Update the actuator
  this.actuate();
};

// Log board state for debugging
GameManager.prototype.logBoardState = function() {
  // Use the same board string creation method as LLM interface
  const boardStr = window.llmInterface ? 
    window.llmInterface.createBoardString(this.grid) : 
    this.createBoardStringFallback(this.grid);

  console.log("Board representation:");
  console.log(boardStr);
};

// Fallback board string creation if LLM interface not available
GameManager.prototype.createBoardStringFallback = function(grid) {
  let boardStr = "";

  // Create a text representation of the board (row by row to match UI)
  for (let y = 0; y < 4; y++) {
    let row = "|";
    for (let x = 0; x < 4; x++) {
      const cell = grid.cells[x][y];
      const value = cell ? cell.value : 0;
      row += ` ${value.toString().padStart(4)} |`;
    }
    boardStr += row + "\n";
  }

  return boardStr;
};

// Check if a move is valid (would change the board state)
GameManager.prototype.isValidMove = function(direction) {
  const originalGrid = this.grid.serialize();
  const testGrid = new Grid(this.size, originalGrid.cells);
  
  const vector = this.getVector(direction);
  const traversals = this.buildTraversals(vector);
  let moved = false;
  
  // Test the move without actually changing the game state
  traversals.x.forEach((x) => {
    traversals.y.forEach((y) => {
      const cell = { x: x, y: y };
      const tile = testGrid.cellContent(cell);
      
      if (tile) {
        const positions = this.findFarthestPositionForGrid(testGrid, cell, vector);
        const next = testGrid.cellContent(positions.next);
        
        // Check if tile would move or merge
        if (next && next.value === tile.value && !next.mergedFrom) {
          moved = true; // Would merge
        } else if (!this.positionsEqual(cell, positions.farthest)) {
          moved = true; // Would move
        }
      }
    });
  });
  
  return moved;
};

// Helper function to find farthest position for a test grid
GameManager.prototype.findFarthestPositionForGrid = function(grid, cell, vector) {
  let previous;
  
  do {
    previous = cell;
    cell = { x: previous.x + vector.x, y: previous.y + vector.y };
  } while (grid.withinBounds(cell) && grid.cellAvailable(cell));
  
  return {
    farthest: previous,
    next: cell
  };
};

// Get a valid random move that's different from invalid moves
GameManager.prototype.getValidRandomMove = function(invalidMoves = []) {
  const allMoves = [0, 1, 2, 3]; // up, right, down, left
  const validMoves = allMoves.filter(move => 
    this.isValidMove(move) && !invalidMoves.includes(move)
  );
  
  if (validMoves.length > 0) {
    return validMoves[Math.floor(Math.random() * validMoves.length)];
  }
  
  // If no moves excluding invalid ones, try any valid move
  const anyValidMoves = allMoves.filter(move => this.isValidMove(move));
  if (anyValidMoves.length > 0) {
    return anyValidMoves[Math.floor(Math.random() * anyValidMoves.length)];
  }
  
  return -1; // No valid moves available
};

// Disable continue and terminate buttons when game is over
GameManager.prototype.disableGameOverButtons = function() {
  const startButton = document.getElementById("start-game-button");
  const giveUpButton = document.getElementById("give-up-button");
  
  if (startButton) {
    startButton.style.opacity = "0.5";
    startButton.style.pointerEvents = "none";
    startButton.style.cursor = "not-allowed";
  }
  
  if (giveUpButton) {
    giveUpButton.style.opacity = "0.5";
    giveUpButton.style.pointerEvents = "none";
    giveUpButton.style.cursor = "not-allowed";
  }
};

// Return true if the game is lost, or has won and the user hasn't kept playing
GameManager.prototype.isTerminated = function () {
  return this.over || (this.won && !this.keepPlaying);
};