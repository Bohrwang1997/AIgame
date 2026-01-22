// LiteLLM Configuration
const LiteLLMConfig = {
  // Set your LiteLLM API key here if you want to use cloud monitoring
  apiKey: "sk-n8veQhLQehmPc7z_Jl1jBQ",
  
  // LiteLLM callback URL
  callbackUrl: "http://localhost:4000/api/callback",
  
  // Enable/disable monitoring
  enabled: true,
  
  // Default user ID (can be overridden)
  userId: "anonymous_user",
  
  // Default metadata
  metadata: {
    application: "2048_game",
    environment: "browser",
    version: "1.0.0"
  }
};

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = LiteLLMConfig;
}