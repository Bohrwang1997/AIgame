// Wait till the browser is ready to render the game (avoids glitches)
// Global flag to track if models have been fetched
window.modelsAlreadyFetched = true; // Set to true since we're using a fixed model with vLLM

window.requestAnimationFrame(function () {
  // Load vLLM config if available
  if (!window.vLLMConfig) {
    window.vLLMConfig = {
      apiEndpoint: "https://vllm.ai4future.website/v1",
      defaultModel: "",
      timeout: 20000
    };
  }
  
  // Initialize LLM interface and fetch available models
  window.llmInterface = new LLMInterface();
  window.llmInterface.refreshModels();
  
  // Initialize game
  new GameManager(4, KeyboardInputManager, HTMLActuator, LocalStorageManager);
  
  // Initialize chat container resizing
  initializeChatResize();
  
  // Initialize walkthrough for first-time users
  if (Walkthrough.isFirstTimeUser()) {
    // Small delay to ensure everything is loaded
    setTimeout(() => {
      initializeWalkthrough();
    }, 1000);
  }
});

// Keyboard Input Manager
function KeyboardInputManager() {
  this.events = {};

  if (window.navigator.msPointerEnabled) {
    //Internet Explorer 10 style
    this.eventTouchstart    = "MSPointerDown";
    this.eventTouchmove     = "MSPointerMove";
    this.eventTouchend      = "MSPointerUp";
  } else {
    this.eventTouchstart    = "touchstart";
    this.eventTouchmove     = "touchmove";
    this.eventTouchend      = "touchend";
  }

  this.listen();
}

KeyboardInputManager.prototype.on = function (event, callback) {
  if (!this.events[event]) {
    this.events[event] = [];
  }
  this.events[event].push(callback);
};

KeyboardInputManager.prototype.emit = function (event, data) {
  var callbacks = this.events[event];
  if (callbacks) {
    callbacks.forEach(function (callback) {
      callback(data);
    });
  }
};

KeyboardInputManager.prototype.listen = function () {
  var self = this;

  var map = {
    38: 0, // Up
    39: 1, // Right
    40: 2, // Down
    37: 3, // Left
    75: 0, // Vim up
    76: 1, // Vim right
    74: 2, // Vim down
    72: 3, // Vim left
    87: 0, // W
    68: 1, // D
    83: 2, // S
    65: 3  // A
  };
  
  // Set up start/stop game button
  var startGameButton = document.getElementById("start-game-button");
  if (startGameButton) {
    startGameButton.addEventListener("click", function(event) {
      event.preventDefault();
      self.emit("toggleGame");
    });
  }
  
  // Set up give up button
  var giveUpButton = document.getElementById("give-up-button");
  if (giveUpButton) {
    giveUpButton.addEventListener("click", function(event) {
      event.preventDefault();
      self.emit("giveUp");
    });
  }

  // Respond to direction keys
  document.addEventListener("keydown", function (event) {
    // Ignore keyboard events when focus is on the prompt editor
    if (document.activeElement && document.activeElement.id === "prompt-editor") {
      return;
    }
    
    var modifiers = event.altKey || event.ctrlKey || event.metaKey ||
                    event.shiftKey;
    var mapped    = map[event.which];

    if (!modifiers) {
      if (mapped !== undefined) {
        event.preventDefault();
        self.emit("move", mapped);
      }
    }

    // R key restarts the game
    if (!modifiers && event.which === 82) {
      self.restart.call(self, event);
    }
  });

  // Respond to button presses
  this.bindButtonPress(".retry-button", this.restart);
  this.bindButtonPress(".restart-button", this.restart);
  this.bindButtonPress(".restart-button", this.restart);
  this.bindButtonPress(".keep-playing-button", this.keepPlaying);

  // Player type selection
  var playerTypeSelect = document.getElementById("player-type");
  var modelSelection = document.querySelector(".model-selection");
  var llmModelSelect = document.getElementById("llm-model");
  var refreshModelsBtn = document.getElementById("refresh-models");
  var startGameButton = document.getElementById("start-game-button");
  
  if (playerTypeSelect) {
    playerTypeSelect.addEventListener("change", function() {
      var playerType = this.value;
      self.emit("playerTypeChange", playerType);
      
      // Show/hide LLM model selection and Start Game button based on player type
      if (playerType === "llm") {
        modelSelection.style.display = "inline-flex";
        startGameButton.style.display = "inline-block";
      } else {
        modelSelection.style.display = "none";
        startGameButton.style.display = "none";
      }
    });
  }
  
  // LLM model selection
  if (llmModelSelect) {
    llmModelSelect.addEventListener("change", function() {
      var model = this.value;
      self.emit("modelChange", model);
    });
  }

  // Refresh models button - for vLLM we just confirm the model is available
  if (refreshModelsBtn) {
    refreshModelsBtn.addEventListener("click", function() {
      if (window.llmInterface) {
        // For vLLM, we just check if the API is accessible and force Qwen3-4B
        fetch(`${window.vLLMConfig.apiEndpoint}/models`)
          .then(response => {
            if (response.ok) {
              return response.json();
            } else {
              throw new Error(`API returned ${response.status}`);
            }
          })
          .then(data => {
            console.log("vLLM API is accessible, models:", data);
            // Update with actual available models
            if (window.llmInterface) {
              window.llmInterface.refreshModels();
            }
            alert(`vLLM API is accessible - Found ${data.data ? data.data.length : 0} models`);
          })
          .catch(error => {
            console.error("Error accessing vLLM API:", error);
            alert("Error accessing vLLM API. Check if the server is running.");
          });
      }
    });
  }
};

KeyboardInputManager.prototype.restart = function (event) {
  event.preventDefault();
  this.emit("restart");
};

KeyboardInputManager.prototype.keepPlaying = function (event) {
  event.preventDefault();
  this.emit("keepPlaying");
};

KeyboardInputManager.prototype.bindButtonPress = function (selector, fn) {
  var button = document.querySelector(selector);
  button.addEventListener("click", fn.bind(this));
  button.addEventListener(this.eventTouchend, fn.bind(this));
};

// HTML Actuator
function HTMLActuator() {
  this.tileContainer    = document.querySelector(".tile-container");
  this.scoreContainer   = document.querySelector(".score-container");
  this.bestContainer    = document.querySelector(".best-container");
  this.messageContainer = document.querySelector(".game-message");

  this.score = 0;
}

HTMLActuator.prototype.actuate = function (grid, metadata) {
  var self = this;

  window.requestAnimationFrame(function () {
    self.clearContainer(self.tileContainer);

    grid.cells.forEach(function (column) {
      column.forEach(function (cell) {
        if (cell) {
          self.addTile(cell);
        }
      });
    });

    self.updateScore(metadata.score);
    self.updateBestScore(metadata.bestScore);

    if (metadata.terminated) {
      if (metadata.over) {
        self.message(false); // You lose
      } else if (metadata.won) {
        self.message(true); // You win!
      }
    }
  });
};

// Continues the game (both restart and keep playing)
HTMLActuator.prototype.continueGame = function () {
  this.clearMessage();
};

HTMLActuator.prototype.clearContainer = function (container) {
  while (container.firstChild) {
    container.removeChild(container.firstChild);
  }
};

HTMLActuator.prototype.addTile = function (tile) {
  var self = this;

  var wrapper   = document.createElement("div");
  var inner     = document.createElement("div");
  var position  = tile.previousPosition || { x: tile.x, y: tile.y };
  var positionClass = this.positionClass(position);

  // We can't use classlist because it somehow glitches when replacing classes
  var classes = ["tile", "tile-" + tile.value, positionClass];

  if (tile.value > 2048) classes.push("tile-super");

  this.applyClasses(wrapper, classes);

  inner.classList.add("tile-inner");
  inner.textContent = tile.value;

  if (tile.previousPosition) {
    // Make sure that the tile gets rendered in the previous position first
    window.requestAnimationFrame(function () {
      classes[2] = self.positionClass({ x: tile.x, y: tile.y });
      self.applyClasses(wrapper, classes); // Update the position
    });
  } else if (tile.mergedFrom) {
    classes.push("tile-merged");
    this.applyClasses(wrapper, classes);

    // Render the tiles that merged
    tile.mergedFrom.forEach(function (merged) {
      self.addTile(merged);
    });
  } else {
    classes.push("tile-new");
    this.applyClasses(wrapper, classes);
  }

  // Add the inner part of the tile to the wrapper
  wrapper.appendChild(inner);

  // Put the tile on the board
  this.tileContainer.appendChild(wrapper);
};

HTMLActuator.prototype.applyClasses = function (element, classes) {
  element.setAttribute("class", classes.join(" "));
};

HTMLActuator.prototype.normalizePosition = function (position) {
  return { x: position.x + 1, y: position.y + 1 };
};

HTMLActuator.prototype.positionClass = function (position) {
  position = this.normalizePosition(position);
  return "tile-position-" + position.x + "-" + position.y;
};

HTMLActuator.prototype.updateScore = function (score) {
  this.clearContainer(this.scoreContainer);

  var difference = score - this.score;
  this.score = score;

  this.scoreContainer.textContent = this.score;

  if (difference > 0) {
    var addition = document.createElement("div");
    addition.classList.add("score-addition");
    addition.textContent = "+" + difference;

    this.scoreContainer.appendChild(addition);
  }
};

HTMLActuator.prototype.updateBestScore = function (bestScore) {
  this.bestContainer.textContent = bestScore;
};

HTMLActuator.prototype.message = function (won) {
  var type    = won ? "game-won" : "game-over";
  var message = won ? "You win!" : "Game over!";

  this.messageContainer.classList.add(type);
  this.messageContainer.getElementsByTagName("p")[0].textContent = message;
};

HTMLActuator.prototype.clearMessage = function () {
  // IE only takes one value to remove at a time.
  this.messageContainer.classList.remove("game-won");
  this.messageContainer.classList.remove("game-over");
};

// Local Storage Manager
function LocalStorageManager() {
  this.bestScoreKey     = "bestScore";
  this.gameStateKey     = "gameState";

  var supported = this.localStorageSupported();
  this.storage = supported ? window.localStorage : window.fakeStorage;
}

LocalStorageManager.prototype.localStorageSupported = function () {
  var testKey = "test";

  try {
    var storage = window.localStorage;
    storage.setItem(testKey, "1");
    storage.removeItem(testKey);
    return true;
  } catch (error) {
    return false;
  }
};

// Best score getters/setters
LocalStorageManager.prototype.getBestScore = function () {
  return this.storage.getItem(this.bestScoreKey) || 0;
};

LocalStorageManager.prototype.setBestScore = function (score) {
  this.storage.setItem(this.bestScoreKey, score);
};

// Game state getters/setters and clearing
LocalStorageManager.prototype.getGameState = function () {
  var stateJSON = this.storage.getItem(this.gameStateKey);
  return stateJSON ? JSON.parse(stateJSON) : null;
};

LocalStorageManager.prototype.setGameState = function (gameState) {
  this.storage.setItem(this.gameStateKey, JSON.stringify(gameState));
};

LocalStorageManager.prototype.clearGameState = function () {
  this.storage.removeItem(this.gameStateKey);
};

// Grid
function Grid(size, previousState) {
  this.size = size;
  this.cells = previousState ? this.fromState(previousState) : this.empty();
}

// Build a grid of the specified size
Grid.prototype.empty = function () {
  var cells = [];

  for (var x = 0; x < this.size; x++) {
    var row = cells[x] = [];

    for (var y = 0; y < this.size; y++) {
      row.push(null);
    }
  }

  return cells;
};

Grid.prototype.fromState = function (state) {
  var cells = [];

  for (var x = 0; x < this.size; x++) {
    var row = cells[x] = [];

    for (var y = 0; y < this.size; y++) {
      var tile = state[x][y];
      row.push(tile ? new Tile(tile.position, tile.value) : null);
    }
  }

  return cells;
};

// Find the first available random position
Grid.prototype.randomAvailableCell = function () {
  var cells = this.availableCells();

  if (cells.length) {
    return cells[Math.floor(Math.random() * cells.length)];
  }
};

Grid.prototype.availableCells = function () {
  var cells = [];

  this.eachCell(function (x, y, tile) {
    if (!tile) {
      cells.push({ x: x, y: y });
    }
  });

  return cells;
};

// Call callback for every cell
Grid.prototype.eachCell = function (callback) {
  for (var x = 0; x < this.size; x++) {
    for (var y = 0; y < this.size; y++) {
      callback(x, y, this.cells[x][y]);
    }
  }
};

// Check if there are any cells available
Grid.prototype.cellsAvailable = function () {
  return !!this.availableCells().length;
};

// Check if the specified cell is taken
Grid.prototype.cellAvailable = function (cell) {
  return !this.cellOccupied(cell);
};

Grid.prototype.cellOccupied = function (cell) {
  return !!this.cellContent(cell);
};

Grid.prototype.cellContent = function (cell) {
  if (this.withinBounds(cell)) {
    return this.cells[cell.x][cell.y];
  } else {
    return null;
  }
};

// Inserts a tile at its position
Grid.prototype.insertTile = function (tile) {
  this.cells[tile.x][tile.y] = tile;
};

Grid.prototype.removeTile = function (tile) {
  this.cells[tile.x][tile.y] = null;
};

Grid.prototype.withinBounds = function (position) {
  return position.x >= 0 && position.x < this.size &&
         position.y >= 0 && position.y < this.size;
};

Grid.prototype.serialize = function () {
  var cellState = [];

  for (var x = 0; x < this.size; x++) {
    var row = cellState[x] = [];

    for (var y = 0; y < this.size; y++) {
      row.push(this.cells[x][y] ? this.cells[x][y].serialize() : null);
    }
  }

  return {
    size: this.size,
    cells: cellState
  };
};

// Tile
function Tile(position, value) {
  this.x                = position.x;
  this.y                = position.y;
  this.value            = value || 2;

  this.previousPosition = null;
  this.mergedFrom       = null; // Tracks tiles that merged together
}

Tile.prototype.savePosition = function () {
  this.previousPosition = { x: this.x, y: this.y };
};

Tile.prototype.updatePosition = function (position) {
  this.x = position.x;
  this.y = position.y;
};

Tile.prototype.serialize = function () {
  return {
    position: {
      x: this.x,
      y: this.y
    },
    value: this.value
  };
};

// Initialize walkthrough
function initializeWalkthrough() {
  const walkthrough = new Walkthrough();
  
  // Define comprehensive walkthrough steps
  const steps = [
    {
      element: '.game-intro',
      title: 'Welcome to PromptTensor 2048!',
      content: 'This educational platform demonstrates how Large Language Models can play 2048 through strategic prompt engineering. Let\'s explore the features!'
    },
    {
      element: '.player-selection-container',
      title: 'Choose Your Player Type',
      content: 'Select "Human" to play yourself with keyboard controls, or "LLM" to watch AI models make strategic decisions.'
    },
    {
      element: '.game-container',
      title: 'The Game Board',
      content: 'This is the classic 2048 game board. Combine tiles with the same numbers to reach 2048! Use arrow keys or WASD to move.'
    },
    {
      element: '.above-game',
      title: 'Game Controls',
      content: 'Use "New Game" to restart, "Start Game" to begin AI play, and "Terminate" to stop a running AI game. Check the Leaderboard to see statistics.'
    },
    {
      element: '.chat-container',
      title: 'Game Log & AI Thinking',
      content: 'Watch the game progress here! When AI plays, you\'ll see move decisions and can expand "Show reasoning" to understand the AI\'s thought process.'
    },
    {
      element: '.badge-container',
      title: 'LLM Response Quality',
      content: 'These badges show how well the AI follows instructions. "Perfect" means clean responses, while lower qualities usually indicate low quality/confusing prompt or parsing challenges.'
    },
    {
      element: '.prompt-editor-container',
      title: 'Prompt Engineering Lab',
      content: 'This is where the magic happens! Edit the AI\'s instructions to change its strategy. Try the example prompts or create your own.'
    },
    {
      element: '.leaderboard-summary',
      title: 'Performance Analytics',
      content: 'Track moves, scores, and compare different AI models and prompts. See which strategies work best!'
    }
  ];
  
  walkthrough.start(steps);
}

// Chat container resize functionality
function initializeChatResize() {
  const chatContainer = document.getElementById('chat-container');
  const resizeHandle = chatContainer.querySelector('.resize-handle');
  
  if (!chatContainer || !resizeHandle) return;
  
  let isResizing = false;
  let startY = 0;
  let startHeight = 0;
  
  resizeHandle.addEventListener('mousedown', function(e) {
    isResizing = true;
    startY = e.clientY;
    startHeight = parseInt(document.defaultView.getComputedStyle(chatContainer).height, 10);
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    e.preventDefault();
  });
  
  function handleMouseMove(e) {
    if (!isResizing) return;
    const height = startHeight + (e.clientY - startY);
    if (height >= 300) { // Minimum height
      chatContainer.style.height = height + 'px';
    }
  }
  
  function handleMouseUp() {
    isResizing = false;
    document.removeEventListener('mousemove', handleMouseMove);
    document.removeEventListener('mouseup', handleMouseUp);
  }
}