// LLM Interface for 2048 game
class LLMInterface {
  constructor(model = "") {
    this.model = model || ""; // No default model
    this.supportedModels = []; // Will be populated from API
    this.apiTimeout = 60000; // 60 seconds timeout for API calls
    this.conversationHistory = [];
    this.supportsThinking = true; // vLLM supports thinking via our custom extraction
    this.modelsInitialized = true; // We know the model is available

    // Initialize LiteLLM monitor if not already created
    if (!window.liteLLMMonitor) {
      // Use config if available
      const config = window.LiteLLMConfig || {
        enabled: true,
        verbose: false, // Set to false to suppress logs
        userId: localStorage.getItem('llm_user_id') || 'anonymous_user',
        metadata: {
          application: '2048_game',
          environment: 'browser'
        }
      };

      window.liteLLMMonitor = new LiteLLMMonitor(config);
    }
    this.monitor = window.liteLLMMonitor;

    // Load vLLM config if available
    this.vllmConfig = window.vLLMConfig || {
      apiEndpoint: "https://vllm.ai4future.website/v1",
      defaultModel: "",
      timeout: 20000
    };

    // Initialize prompt editor with default template
    this.initializePromptEditor();
  }

  // Update the model dropdown in the UI
  updateModelDropdown() {
    const modelDropdown = document.getElementById("llm-model");
    if (modelDropdown) {
      // Store current selection if it exists
      const currentSelection = modelDropdown.value;

      // Clear existing options
      modelDropdown.innerHTML = "";

      // Add available models
      if (this.supportedModels.length > 0) {
        this.supportedModels.forEach(model => {
          const option = document.createElement("option");
          option.value = model;
          option.textContent = model;

          // Select this option if it matches the previous selection or current model
          if (model === currentSelection || (currentSelection === "" && model === this.model)) {
            option.selected = true;
          }

          modelDropdown.appendChild(option);
        });
      } else {
        // Add a placeholder if no models are available
        const option = document.createElement("option");
        option.value = "";
        option.textContent = "No models available";
        modelDropdown.appendChild(option);
      }

      // Set the model to match the dropdown selection
      if (modelDropdown.value && modelDropdown.value !== this.model) {
        this.model = modelDropdown.value;
        console.log(`Model updated from dropdown: ${this.model}`);
      }

      // If we have models but no current model selected, select the first one
      if (this.supportedModels.length > 0 && !this.model) {
        this.model = this.supportedModels[0];
        console.log(`Auto-selected first model: ${this.model}`);
      }
    }
  }

  // Reset conversation history
  resetConversation() {
    this.conversationHistory = [];
    console.log(`Conversation history reset for ${this.model}`);
  }

  // Force refresh of available models from vLLM API
  async refreshModels() {
    try {
      const response = await fetch(`${this.vllmConfig.apiEndpoint}/models`);
      if (response.ok) {
        const data = await response.json();
        // Extract model names from API response
        this.supportedModels = data.data ? data.data.map(model => model.id) : [];
        // Set model to first available if we don't have one or current model not in list
        if (this.supportedModels.length > 0) {
          if (!this.model || !this.supportedModels.includes(this.model)) {
            this.model = this.supportedModels[0];
            console.log(`Set model to: ${this.model}`);
          }
        }

        // Update the model dropdown in the UI
        this.updateModelDropdown();

        return this.supportedModels;
      }
    } catch (error) {
      console.error("Error fetching models:", error);
      // No fallback - leave empty if no models available
    }

    this.updateModelDropdown();
    return this.supportedModels;
  }

  // Get a move decision from the LLM
  async getMove(gameState) {
    const startTime = Date.now();
    const callId = `call_${startTime}_${Math.random().toString(36).substring(2, 7)}`;

    // // Check if we have any available models
    // if (!this.model || this.supportedModels.length === 0) {
    //   console.log(`[${startTime}] No models available (model: '${this.model}', supportedModels: ${this.supportedModels.length}), using fallback move`);
    //   return {
    //     move: this.getFallbackMove(),
    //     thinking: "No models available",
    //     duration: 0,
    //     model: "Random",
    //     status: "no_model",
    //     fallback: true
    //   };
    // }

    console.log(`[${startTime}] Starting API request for move ${gameState.moveCount}, model: ${this.model}`);

    // Reset conversation history to prevent it from growing too large
    if (this.conversationHistory.length > 1) {
      this.resetConversation();
    }

    // Create a prompt for the LLM based on the current game state
    const prompt = this.createPrompt(gameState);

    // Add the prompt to conversation history
    this.conversationHistory.push({
      role: "user",
      content: prompt
    });

    try {
      // Call vLLM API with timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => {
        console.log(`[${Date.now()}] API request timed out after ${this.apiTimeout}ms for model ${this.model}`);
        controller.abort();
      }, this.apiTimeout);

      // Payload for the API request
      const requestBody = {
        model: this.model,
        messages: this.conversationHistory,
        temperature: 0.1,          //Controls randomness; higher is more random
        max_tokens: 4086,          //Maximum tokens to generate in the response
        top_p: 0.9,                // Nucleus sampling; limits to top tokens with cumulative probability p
        top_k: 40,                 // Limits sampling to top k tokens at each step
        presence_penalty: 0.5,     // Penalizes new tokens based on presence in generated text
        frequency_penalty: 0.5,    // Penalizes new tokens based on frequency in generated text
      };
      console.log(`%c[vLLM API] REQUEST PAYLOAD:`, 'color: #3498db; font-weight: bold;', requestBody);

      // Use the current model for the API request
      if (!requestBody.model) {
        requestBody.model = this.model || "";
      }

      const response = await fetch(`${this.vllmConfig.apiEndpoint}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
        mode: "cors",
        credentials: "omit"
      });

      console.log(`[${Date.now()}] Received response from vLLM API, status: ${response.status}`);
      clearTimeout(timeoutId);

      const endTime = Date.now();
      const duration = endTime - startTime;
      console.log(`[${endTime}] Response received in ${duration}ms`);

      if (response.ok) {
        const responseData = await response.json();

        // Log the complete API response
        console.log(`%c[vLLM API] RESPONSE DATA (${(duration / 1000).toFixed(2)}s):`, 'color: #27ae60; font-weight: bold;', responseData);

        const responseContent = responseData.choices?.[0]?.message?.content || "";

        // Check for incomplete or invalid response
        if (!responseContent) {
          console.log("Incomplete response from LLM:", responseData);

          // Track failed call with LiteLLM monitor
          if (this.monitor) {
            this.monitor.trackEvent({
              callId: callId,
              model: this.model,
              startTime: startTime,
              endTime: endTime,
              latency: duration,
              success: false,
              error: "Incomplete response",
              promptText: prompt,
              responseText: responseContent || "",
              messages: this.conversationHistory,
              metadata: {
                gameState: {
                  moveCount: gameState.moveCount,
                  score: gameState.score
                }
              }
            });
          }

          return {
            move: this.getFallbackMove(),
            thinking: "Response was incomplete",
            duration: duration,
            model: this.model,
            status: "error",
            error: "Incomplete response",
            fallback: true
          };
        }

        // Add assistant response to conversation history
        this.conversationHistory.push({
          role: "assistant",
          content: responseContent
        });

        // Extract thinking process from reasoning_content or fallback to content
        let thinking = "";
        const reasoningContent = responseData.choices?.[0]?.message?.reasoning_content;

        if (reasoningContent) {
          thinking = reasoningContent;
        } else if (responseContent.includes("<think>") && responseContent.includes("</think>")) {
          const thinkMatch = responseContent.match(/<think>([\s\S]*?)<\/think>/);
          if (thinkMatch) {
            thinking = thinkMatch[1].trim();
          }
        } else if (responseContent) {
          thinking = responseContent;
        }

        // Extract the move direction
        const move = this.extractMove(responseContent);
        const extractionInfo = this.extractionMethod;

        // Track successful call with LiteLLM monitor
        if (this.monitor) {
          this.monitor.trackEvent({
            callId: callId,
            model: this.model,
            startTime: startTime,
            endTime: endTime,
            latency: duration,
            success: true,
            promptText: prompt,
            responseText: responseContent,
            thinking: thinking,
            messages: this.conversationHistory,
            metadata: {
              gameState: {
                moveCount: gameState.moveCount,
                score: gameState.score
              },
              move: move
            }
          });
        }

        return {
          move: move,
          thinking: thinking,
          duration: duration,
          model: this.model,
          status: "success",
          rawResponse: responseContent,
          extractionMethod: extractionInfo
        };
      } else {
        // Get error text safely
        let errorText = "Unknown error";
        try {
          errorText = await response.text();
        } catch (e) {
          console.error("Error reading response text:", e);
        }

        console.error(`Error from vLLM API: ${errorText}`);

        // Track failed call with LiteLLM monitor
        if (this.monitor) {
          this.monitor.trackEvent({
            callId: callId,
            model: this.model,
            startTime: startTime,
            endTime: endTime,
            latency: duration,
            success: false,
            error: errorText,
            promptText: prompt,
            messages: this.conversationHistory,
            metadata: {
              gameState: {
                moveCount: gameState.moveCount,
                score: gameState.score
              }
            }
          });
        }

        return {
          move: this.getFallbackMove(),
          duration: duration,
          model: this.model,
          status: "error",
          error: errorText,
          fallback: true
        };
      }
    } catch (error) {
      const endTime = Date.now();
      const duration = endTime - startTime;
      const errorMessage = error.name === 'AbortError'
        ? `API request timed out for model ${this.model} after ${duration}ms`
        : `Exception when calling vLLM API: ${error}`;

      console.error(errorMessage);

      // Track failed call with LiteLLM monitor
      if (this.monitor) {
        this.monitor.trackEvent({
          callId: callId,
          model: this.model,
          startTime: startTime,
          endTime: endTime,
          latency: duration,
          success: false,
          error: errorMessage,
          promptText: prompt,
          messages: this.conversationHistory,
          metadata: {
            gameState: {
              moveCount: gameState.moveCount,
              score: gameState.score
            }
          }
        });
      }

      return {
        move: this.getFallbackMove(),
        duration: duration,
        model: this.model,
        status: "exception",
        error: error.toString(),
        fallback: true
      };
    }
  }

  // Default prompt template
  defaultPromptTemplate = `
You are playing the 2048 game. Your task is to choose the best move direction.

Current board:
{boardStr}
Current score: {score}

Available moves: up, down, left, right

INSTRUCTIONS:
1. You can use <think>your reasoning</think> to show your thought process.
2. Analyze the board and choose the best move direction.
3. Your final answer must be one of: up, down, left, right

Choose a move direction:`;

  // Basic prompt template (less clear)
  basicPromptTemplate = `Play 2048 game. Look at the board and pick a direction to move. Just say up, down, left or right.`;

  // Advanced prompt template
  advancedPromptTemplate = `You are playing 2048. Analyze and choose the best move.

Board: {boardStr}
Score: {score}

Think step-by-step:
1. Identify largest tiles and their positions
2. Check which moves create merges
3. Evaluate corner/edge strategy
4. Consider space creation

Output format:
Reasoning: [brief analysis]
Move: [up/down/left/right]`;

  // Create a prompt for the LLM based on the current game state
  createPrompt(gameState) {
    const boardStr = this.createBoardString(gameState.grid);

    // Get custom prompt if available, otherwise use default
    const promptEditor = document.getElementById("prompt-editor");
    let promptTemplate = this.defaultPromptTemplate;

    if (promptEditor && promptEditor.value.trim()) {
      promptTemplate = promptEditor.value;
    }

    // Replace placeholders with actual values
    return promptTemplate
      .replace("{boardStr}", boardStr)
      .replace("{score}", gameState.score);
  }

  // Extract the move direction from the LLM response
  extractMove(response) {
    // Check if response is valid
    if (!response || typeof response !== 'string') {
      console.log("Invalid response format, using fallback move");
      this.extractionMethod = { type: 'fallback', quality: 'worst' };
      return this.getFallbackMove();
    }

    // Remove thinking section if present
    let cleanResponse = response;
    if (cleanResponse.includes("<think>") && cleanResponse.includes("</think>")) {
      cleanResponse = cleanResponse.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    }

    // Clean up newlines and convert to lowercase
    cleanResponse = cleanResponse.replace(/\n+/g, " ").trim().toLowerCase();

    // Check for exact matches first
    if (cleanResponse === "up" || cleanResponse === "down" ||
      cleanResponse === "left" || cleanResponse === "right") {
      this.extractionMethod = { type: 'exact', quality: 'perfect' };
      return cleanResponse;
    }

    // Check for various structured patterns
    const patterns = [
      /choose\s+a\s+move\s+direction\s*:\s*(up|down|left|right)/i,
      /final\s+answer[:\s]*```[^`]*\s*(up|down|left|right)\s*```/i,
      /final\s+answer[:\s]*\$\$[^$]*\\boxed\{[^}]*\\text\{(up|down|left|right)\}[^}]*\}/i,
      /answer[:\s]*`(up|down|left|right)`/i,
      /✅[^:]*:[^`]*```[^`]*\s*(up|down|left|right)\s*```/i
    ];

    for (const pattern of patterns) {
      const match = cleanResponse.match(pattern);
      if (match) {
        this.extractionMethod = { type: 'pattern', quality: 'good' };
        return match[1].toLowerCase();
      }
    }

    // Check if any direction appears in the last 10 characters of the response
    // This helps when the direction is at the end of a longer response
    const lastPart = cleanResponse.slice(-10);
    const directions = ["up", "down", "left", "right"];
    for (const dir of directions) {
      if (lastPart.includes(dir)) {
        this.extractionMethod = { type: 'last10', quality: 'fair' };
        return dir;
      }
    }

    // Check if any direction appears anywhere in the response
    for (const dir of directions) {
      if (cleanResponse.includes(dir)) {
        this.extractionMethod = { type: 'anywhere', quality: 'poor' };
        return dir;
      }
    }

    // If no direction found, return a random direction
    console.log("No direction found in response, using fallback move");
    this.extractionMethod = { type: 'fallback', quality: 'worst' };
    return this.getFallbackMove();
  }

  // Get a fallback move when the LLM fails
  getFallbackMove() {
    const directions = ["up", "down", "left", "right"];
    return directions[Math.floor(Math.random() * directions.length)];
  }

  // Get LiteLLM monitoring metrics
  getMonitoringMetrics() {
    if (this.monitor) {
      return this.monitor.getMetrics();
    }
    return null;
  }

  // Reset LiteLLM monitoring metrics
  resetMonitoringMetrics() {
    if (this.monitor) {
      this.monitor.resetMetrics();
      return true;
    }
    return false;
  }

  // Set LiteLLM API key for cloud monitoring
  setLiteLLMApiKey(apiKey) {
    if (this.monitor) {
      this.monitor.apiKey = apiKey;
      return true;
    }
    return false;
  }

  // Count tokens in a prompt using the tokenize API
  async countPromptTokens(prompt) {
    try {
      // Extract base URL from vllmConfig endpoint (remove /v1 path if present)
      const baseUrl = this.vllmConfig.apiEndpoint.replace(/\/v1.*$/, '');
      const tokenizeEndpoint = `${baseUrl}/tokenize`;

      console.log(`Using tokenize endpoint: ${tokenizeEndpoint}`);

      const response = await fetch(tokenizeEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "accept": "application/json"
        },
        body: JSON.stringify({ prompt: prompt }),
        mode: "cors",
        credentials: "omit"
      });

      if (response.ok) {
        const data = await response.json();
        console.log("Token count response:", data);
        return data.count || 0;
      } else {
        console.error("Error counting tokens:", await response.text());
        return 0;
      }
    } catch (error) {
      console.error("Exception when counting tokens:", error);
      return 0;
    }
  }

  // Initialize the prompt editor
  initializePromptEditor() {
    const promptEditor = document.getElementById("prompt-editor");
    const resetPromptBtn = document.getElementById("reset-prompt");
    const applyPromptBtn = document.getElementById("apply-prompt");
    const promptStatus = document.getElementById("prompt-status");
    const promptEditorContainer = document.querySelector(".prompt-editor-container");
    const editTab = document.getElementById("edit-tab");
    const previewTab = document.getElementById("preview-tab");
    const editorPanel = document.getElementById("editor-panel");
    const previewPanel = document.getElementById("preview-panel");

    // Create token counter element if it doesn't exist
    let tokenCounter = document.getElementById("token-counter");
    if (!tokenCounter) {
      tokenCounter = document.createElement("span");
      tokenCounter.id = "token-counter";
      tokenCounter.className = "token-counter";
      tokenCounter.textContent = "Tokens: calculating...";

      // Find the LLM Prompt Editor heading
      const promptEditorHeading = promptEditorContainer.querySelector("h3");
      if (promptEditorHeading) {
        promptEditorHeading.appendChild(tokenCounter);
      }
    }

    // Function to update token count
    const updateTokenCount = async () => {
      if (promptEditor && tokenCounter) {
        tokenCounter.textContent = "Tokens: calculating...";
        const tokenCount = await this.countPromptTokens(promptEditor.value);
        tokenCounter.textContent = `Tokens: ${tokenCount}`;
      }
    };

    if (promptEditor && resetPromptBtn && applyPromptBtn) {
      // Set initial value
      promptEditor.value = this.defaultPromptTemplate;

      // Count initial tokens
      updateTokenCount();

      // Initialize Markdown preview
      const updatePreview = () => {
        if (typeof marked !== 'undefined') {
          previewPanel.innerHTML = marked.parse(promptEditor.value);
        } else {
          previewPanel.textContent = "Markdown preview not available";
        }
      };

      // Tab switching functionality
      editTab.addEventListener("click", () => {
        editTab.classList.add("active");
        previewTab.classList.remove("active");
        editorPanel.style.display = "block";
        previewPanel.style.display = "none";
      });

      previewTab.addEventListener("click", () => {
        previewTab.classList.add("active");
        editTab.classList.remove("active");
        previewPanel.style.display = "block";
        editorPanel.style.display = "none";
        updatePreview();
      });

      // Debounce function to limit API calls
      const debounce = (func, delay) => {
        let timeout;
        return (...args) => {
          clearTimeout(timeout);
          timeout = setTimeout(() => func(...args), delay);
        };
      };

      // Debounced token counter
      const debouncedTokenCount = debounce(updateTokenCount, 500);

      // Update preview when editor content changes
      promptEditor.addEventListener("input", () => {
        if (previewPanel.style.display !== "none") {
          updatePreview();
        }
        debouncedTokenCount();
      });

      // Add event listener for reset button
      resetPromptBtn.addEventListener("click", () => {
        promptEditor.value = this.defaultPromptTemplate;
        updatePreview();
        updateTokenCount();
        this.showPromptStatus("Reset to default");
      });

      // Add event listeners for example buttons
      const basicPromptBtn = document.getElementById("basic-prompt");
      const advancedPromptBtn = document.getElementById("advanced-prompt");

      if (basicPromptBtn) {
        basicPromptBtn.addEventListener("click", () => {
          promptEditor.value = this.basicPromptTemplate;
          updatePreview();
          updateTokenCount();
          this.showPromptStatus("Basic prompt loaded");
        });
      }

      if (advancedPromptBtn) {
        advancedPromptBtn.addEventListener("click", () => {
          promptEditor.value = this.advancedPromptTemplate;
          updatePreview();
          updateTokenCount();
          this.showPromptStatus("Advanced prompt loaded");
        });
      }

      // Add event listener for apply button
      applyPromptBtn.addEventListener("click", async () => {
        // Save the prompt (it's already used from the textarea directly)
        promptEditor.blur(); // Remove focus

        // Update token count immediately (not using the debounced version)
        if (promptEditor && tokenCounter) {
          tokenCounter.textContent = "Tokens: calculating...";
          const tokenCount = await this.countPromptTokens(promptEditor.value);
          tokenCounter.textContent = `Tokens: ${tokenCount}`;
        }

        this.showPromptStatus("Changes applied!");

        // Scroll to game board after a delay with acceleration
        setTimeout(() => {
          const gameContainer = document.querySelector(".score-container"); // Target to scroll to
          if (gameContainer) {
            // Custom accelerated scroll
            const startPosition = window.pageYOffset;
            const targetPosition = gameContainer.getBoundingClientRect().top + window.pageYOffset;
            const distance = targetPosition - startPosition;
            const duration = 800;
            let start = null;

            function step(timestamp) {
              if (!start) start = timestamp;
              const progress = timestamp - start;
              const easeInOutQuad = t => t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
              const fraction = Math.min(progress / duration, 1);

              window.scrollTo(0, startPosition + distance * easeInOutQuad(fraction));

              if (progress < duration) {
                window.requestAnimationFrame(step);
              }
            }

            window.requestAnimationFrame(step);
          }
        }, 500);

        // Set focus to the game container to ensure keyboard controls work
        document.activeElement.blur();
        window.focus();
      });

      // Show/hide prompt editor based on player type
      const playerTypeSelect = document.getElementById("player-type");
      if (playerTypeSelect) {
        const updatePromptEditorVisibility = () => {
          if (playerTypeSelect.value === "llm") {
            promptEditorContainer.style.display = "block";
          } else {
            promptEditorContainer.style.display = "none";
          }
        };

        // Initial visibility
        updatePromptEditorVisibility();

        // Update visibility when player type changes
        playerTypeSelect.addEventListener("change", updatePromptEditorVisibility);
      }
    }
  }

  // Create board string representation
  createBoardString(grid) {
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
  }

  // Show status message with animation
  showPromptStatus(message) {
    const promptStatus = document.getElementById("prompt-status");
    if (promptStatus) {
      promptStatus.textContent = message;
      promptStatus.classList.add("show");

      // Hide after 2 seconds
      setTimeout(() => {
        promptStatus.classList.remove("show");
      }, 2000);
    }
  }
}