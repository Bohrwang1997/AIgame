// Game statistics manager for 2048
class GameStats {
  constructor() {
    this.stats = this.loadStats();
  }

  // Load stats from local storage
  loadStats() {
    const savedStats = localStorage.getItem('game2048_stats');
    if (savedStats) {
      try {
        return JSON.parse(savedStats);
      } catch (e) {
        console.error("Error parsing saved stats:", e);
      }
    }
    
    // Default stats structure with dummy data
    return {
      leaderboard: {
        'GPT-4o-mini': {
          playerType: 'llm',
          modelName: 'GPT-4o-mini',
          wins: 12,
          losses: 3,
          dnf: 0,
          totalMoves: 1905,
          totalScore: 126480,
          matchesPlayed: 15,
          prompt: 'You are playing 2048. Analyze the board {boardStr} and choose the best move direction. Focus on keeping large tiles in corners and creating merge opportunities.'
        },
        'Claude-3.5-Sonnet': {
          playerType: 'llm',
          modelName: 'Claude-3.5-Sonnet',
          wins: 8,
          losses: 4,
          dnf: 0,
          totalMoves: 1608,
          totalScore: 94692,
          matchesPlayed: 12,
          prompt: 'Play 2048 strategically. Keep the highest tile in a corner and build towards it. Choose: up, down, left, or right. Board State: {boardStr}'
        },
        'Qwen2.5-7B': {
          playerType: 'llm',
          modelName: 'Qwen2.5-7B',
          wins: 3,
          losses: 4,
          dnf: 1,
          totalMoves: 1248,
          totalScore: 49872,
          matchesPlayed: 8,
          prompt: 'Simple 2048 prompt: Look at board, pick best direction. Answer with just: up, down, left, right'
        },
        'human': {
          playerType: 'human',
          modelName: null,
          wins: 4,
          losses: 1,
          dnf: 0,
          totalMoves: 445,
          totalScore: 62835,
          matchesPlayed: 5,
          prompt: ''
        }
      },
      recentMatches: [
        {
          playerType: 'llm',
          modelName: 'GPT-4o-mini',
          won: true,
          dnf: false,
          moves: 98,
          score: 11234,
          duration: 0,
          date: new Date('2025-01-27').toISOString(),
          prompt: 'You are playing 2048. Analyze the board {boardStr} and choose the best move direction. Focus on keeping large tiles in corners and creating merge opportunities.'
        },
        {
          playerType: 'llm',
          modelName: 'Claude-3.5-Sonnet',
          won: false,
          dnf: false,
          moves: 156,
          score: 6789,
          duration: 0,
          date: new Date('2025-01-27').toISOString(),
          prompt: 'Play 2048 strategically. Keep the highest tile in a corner and build towards it. Choose: up, down, left, or right. Board State: {boardStr}'
        },
        {
          playerType: 'human',
          modelName: null,
          won: true,
          dnf: false,
          moves: 67,
          score: 15432,
          duration: 0,
          date: new Date('2025-01-26').toISOString(),
          prompt: ''
        },
        {
          playerType: 'llm',
          modelName: 'Qwen2.5-7B',
          won: false,
          dnf: true,
          moves: 45,
          score: 3456,
          duration: 0,
          date: new Date('2025-01-26').toISOString(),
          prompt: 'Simple 2048 prompt: Look at board, pick best direction. Answer with just: up, down, left, right'
        }
      ]
    };
  }

  // Save stats to local storage
  saveStats() {
    localStorage.setItem('game2048_stats', JSON.stringify(this.stats));
  }

  // Record a match result
  recordMatch(playerType, modelName, won, moves, score, duration, dnf = false) {
    const playerKey = playerType === 'human' ? 'human' : (modelName || 'LLM');
    
    // Get current prompt if it's an LLM player
    let prompt = "";
    if (playerType === "llm") {
      const promptEditor = document.getElementById("prompt-editor");
      if (promptEditor) {
        prompt = promptEditor.value || this.getDefaultPrompt();
      } else {
        prompt = this.getDefaultPrompt();
      }
    }
    
    // Update leaderboard
    if (!this.stats.leaderboard[playerKey]) {
      this.stats.leaderboard[playerKey] = {
        playerType: playerType,
        modelName: modelName,
        wins: 0,
        losses: 0,
        dnf: 0,
        totalMoves: 0,
        totalScore: 0,
        matchesPlayed: 0,
        prompt: prompt
      };
    } else if (playerType === "llm" && prompt) {
      // Update the prompt if it has changed
      this.stats.leaderboard[playerKey].prompt = prompt;
    }
    
    const playerStats = this.stats.leaderboard[playerKey];
    playerStats.matchesPlayed++;
    playerStats.totalMoves += moves;
    playerStats.totalScore += score;
    
    if (dnf) {
      playerStats.dnf = (playerStats.dnf || 0) + 1;
    } else if (won) {
      playerStats.wins++;
    } else {
      playerStats.losses++;
    }
    
    // Add to recent matches
    const match = {
      playerType: playerType,
      modelName: modelName,
      won: won,
      dnf: dnf,
      moves: moves,
      score: score,
      duration: duration,
      date: new Date().toISOString(),
      prompt: playerType === "llm" ? prompt : ""
    };
    
    this.stats.recentMatches.unshift(match);
    
    // Keep only the last 10 matches
    if (this.stats.recentMatches.length > 10) {
      this.stats.recentMatches.pop();
    }
    
    // Save updated stats
    this.saveStats();
    
    // Update UI
    this.updateLeaderboardUI();
  }

  // Get formatted leaderboard data
  getLeaderboard() {
    const leaderboard = [];
    
    for (const playerKey in this.stats.leaderboard) {
      const player = this.stats.leaderboard[playerKey];
      leaderboard.push({
        name: player.playerType === 'human' ? 'Human' : (player.modelName || 'LLM'),
        winRate: player.matchesPlayed > 0 ? (player.wins / player.matchesPlayed * 100).toFixed(1) + '%' : '0%',
        matchesPlayed: player.matchesPlayed,
        avgMoves: player.matchesPlayed > 0 ? Math.round(player.totalMoves / player.matchesPlayed) : 0,
        avgScore: player.matchesPlayed > 0 ? Math.round(player.totalScore / player.matchesPlayed) : 0,
        prompt: player.prompt || "",
        playerType: player.playerType
      });
    }
    
    // Sort by win rate (descending)
    leaderboard.sort((a, b) => {
      const aRate = parseFloat(a.winRate);
      const bRate = parseFloat(b.winRate);
      return bRate - aRate;
    });
    
    return leaderboard;
  }

  // Get default prompt template
  getDefaultPrompt() {
    return `You are playing the 2048 game. Your task is to choose the best move direction.

Current board:
{boardStr}
Current score: {score}

Available moves: up, down, left, right

INSTRUCTIONS:
1. You can use <think>your reasoning</think> to show your thought process.
2. Analyze the board and choose the best move direction.
3. Your final answer must be one of: up, down, left, right

Choose a move direction:`;
  }

  // Get recent matches
  getRecentMatches() {
    return this.stats.recentMatches.map(match => ({
      player: match.playerType === 'human' ? 'Human' : (match.modelName || 'LLM'),
      playerType: match.playerType,
      modelName: match.modelName,
      result: match.dnf ? 'DNF' : (match.won ? 'Win' : 'Loss'),
      moves: match.moves,
      score: match.score,
      date: new Date(match.date).toLocaleString(),
      prompt: match.prompt || ""
    }));
  }

  // Update the leaderboard UI
  updateLeaderboardUI() {
    const leaderboard = this.getLeaderboard();
    const recentMatches = this.getRecentMatches();
    
    // Update leaderboard table
    const leaderboardBody = document.getElementById('leaderboard-body');
    if (leaderboardBody) {
      leaderboardBody.innerHTML = '';
      
      // Check if we're on the main page or leaderboard page
      const isLeaderboardPage = window.location.pathname.includes('leaderboard.html');
      
      if (isLeaderboardPage) {
        // Show full leaderboard on leaderboard page
        leaderboard.forEach((player, index) => {
          const row = document.createElement('tr');
          
          // No prompt column in leaderboard
          
          row.innerHTML = `
            <td>${player.name}</td>
            <!-- <td>${player.winRate}</td> -->
            <td>${player.matchesPlayed}</td>
            <td>${player.avgMoves}</td>
            <td>${player.avgScore.toLocaleString()}</td>
          `;
          leaderboardBody.appendChild(row);
        });
      } else {
        // Show only top 3 players on main page
        const topPlayers = leaderboard.slice(0, 3);
        topPlayers.forEach(player => {
          const row = document.createElement('tr');
          row.innerHTML = `
            <td>${player.name}</td>
            <!-- <td>${player.winRate}</td> -->
            <td>${player.matchesPlayed}</td>
            <td>${player.avgMoves}</td>
            <td>${player.avgScore.toLocaleString()}</td>
          `;
          leaderboardBody.appendChild(row);
        });
      }
    }
    
    // Update recent matches table
    const recentMatchesBody = document.getElementById('recent-matches-body');
    if (recentMatchesBody) {
      recentMatchesBody.innerHTML = '';
      
      recentMatches.forEach((match, index) => {
        const row = document.createElement('tr');
        
        // Create prompt toggle and preview if it's an LLM player with a prompt
        let promptCell = '';
        if (match.playerType === 'llm' && match.prompt && match.player !== 'Random') {
          const promptId = `prompt-preview-rm-${index}`;
          promptCell = `
            <td>
              <button class="prompt-toggle" data-prompt-id="${promptId}">Show Prompt</button>
              <div id="${promptId}" class="prompt-preview">${match.prompt}</div>
            </td>
          `;
        } else if (match.playerType === 'human') {
          promptCell = '<td>Manual Play</td>';
        } else {
          promptCell = '<td>N/A</td>';
        }
        
        row.innerHTML = `
          <td>${match.player}</td>
          <td>${match.result}</td>
          <td>${match.moves}</td>
          <td>${match.score.toLocaleString()}</td>
          <td>${match.date}</td>
          ${promptCell}
        `;
        recentMatchesBody.appendChild(row);
      });
    }
  }
}