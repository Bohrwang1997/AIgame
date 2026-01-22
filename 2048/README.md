# 2048 Game with vLLM Integration

An enhanced version of the classic 2048 game with AI player capabilities powered by vLLM.

## Features

- Classic 2048 gameplay with keyboard arrow controls
- Two player types:
  - Human player: Control with keyboard arrow keys
  - AI player: Dynamic model selection from available vLLM models
- AI thinking visualization showing the model's reasoning process
- Action log to track moves with board state logging
- Leaderboard system to track performance statistics
- Recent match history
- Custom prompt engineering interface
- Move validation to prevent invalid moves
- Fallback random moves when no models are available

## How It Works

### Human Player
- Use keyboard arrow keys to move tiles
- Game statistics are recorded when you win (reach 2048) or lose

### AI Player
- Select "LLM" from the player type dropdown
- Choose from available models in the model dropdown
- Click "Start Game" to begin AI gameplay
- The AI will automatically make moves based on the current game state
- AI thinking process is displayed in the game log
- Game statistics are recorded for AI players
- If no models are available, the system uses random moves with "Random" as the player name
- Invalid moves are automatically retried with new API calls

### Leaderboard
- Tracks win rate, total matches, average moves, and average score
- Shows recent match history
- Statistics are stored in local storage

## Technical Implementation

- The game dynamically fetches available models from the vLLM API
- Models receive the current board state as a text representation
- The system validates moves before execution to prevent invalid actions
- Board representation matches the UI display (row-by-row format)
- Move validation includes retry logic for invalid LLM responses
- Fallback to random moves when no models are available
- Game statistics are tracked and displayed in the leaderboard
- Custom prompt engineering allows users to modify AI behavior

## Setup

The game requires a running vLLM server with any compatible model. Example setup:

```bash
docker run --runtime nvidia --gpus all \
  --name my_vllm_container \
  -v ~/.cache/huggingface:/root/.cache/huggingface \
  --env "HUGGING_FACE_HUB_TOKEN=your_token_here" \
  -p 8000:8000 \
  --ipc=host \
  vllm/vllm-openai:latest \
  --model your_model_name \
  --gpu-memory-utilization 0.8
```

### No Model Fallback
If no vLLM server is available or no models are loaded, the game will:
- Display "Random" as the player name
- Use random move generation
- Continue normal gameplay without API calls

## Configuration

The vLLM API endpoint is configured in `static/vllm_config.js`. By default, it points to `https://vllm.ai4future.website/v1`.

### Key Configuration Options
- `apiEndpoint`: vLLM server URL
- `timeout`: API request timeout (default: 20000ms)
- Dynamic model detection from `/models` endpoint
- No hardcoded model dependencies

### Nginx Configuration

The vLLM API is exposed through the subdomain `vllm.ai4future.website` using Nginx as a reverse proxy.

## Files

- `index.html`: Main game page
- `static/llm_interface.js`: Interface for communicating with the vLLM API
- `static/vllm_config.js`: Configuration for the vLLM API
- `static/game_manager.js`: Game logic with move validation
- `static/application.js`: Application initialization
- `static/game_stats.js`: Statistics tracking and leaderboard
- `static/style_additions.css`: Enhanced UI styling

## Key Features

### Move Validation
- Validates moves before execution
- Retries invalid LLM responses
- Prevents wasted moves that don't change board state

### Board Representation
- Text-based board format sent to LLM
- Matches UI display exactly (row-by-row)
- Console logging for debugging

### Prompt Engineering
- Customizable prompts for AI behavior
- Markdown support in prompt editor
- Token counting for prompt optimization

## Credits

This game is part of the CUHKJC AI For The Future Project.