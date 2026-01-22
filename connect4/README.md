# LLM Connect 4

A Connect 4 game that allows you to play against LLM-powered AI opponents.

## Features

- Play Connect 4 against different LLM models (Gemma, Qwen, DeepSeek)
- View the AI's thinking process in real-time
- Track game statistics and view a leaderboard
- Human vs. AI or AI vs. AI gameplay
- SSH tunnel support for connecting to remote Ollama instances

## Installation

1. Clone the repository
2. Install dependencies:
   ```
   pip install -r requirements.txt
   ```
3. Make sure you have Ollama installed and running with the required models

## Usage

### Local Mode

1. Run the Flask application:
   ```
   python app.py
   ```
2. Open your browser and navigate to `http://localhost:5000`
3. Configure player types and start a new game

### Remote Mode (SSH Tunnel)

For using a remote server with more powerful GPU/CPU resources:

1. Close any local Ollama instances to avoid port conflicts
2. Set up an SSH tunnel to the remote server:
   ```
   ssh -N -L 11434:remote_ollama_ip:11434 username@server -p port
   ```
3. Run the application in tunnel mode:
   ```
   python app.py --tunnel
   ```
4. Open your browser and navigate to `http://localhost:5000`

You can also specify a custom port if needed:
```
python app.py --tunnel --port 12345
```

## Requirements

- Python 3.8+
- Flask
- Ollama with LLM models (gemma3:latest, qwen3:latest, deepseek-r1:8b)
- SSH client (for remote mode)

## Project Structure

- `app.py`: Main Flask application
- `game_engine.py`: Connect 4 game logic
- `llm_interface.py`: Interface for communicating with LLM models
- `game_stats.py`: Game statistics tracking
- `templates/`: HTML templates for the web interface
- `resources/`: Static resources (logos, etc.)

## License

MIT