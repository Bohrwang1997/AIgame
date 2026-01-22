// vLLM Configuration
const vLLMConfig = {
  // vLLM API endpoint
  apiEndpoint: "https://vllm.ai4future.website/v1",
  
  // Default model - only Qwen3-4B is available
  defaultModel: "",
  
  // API timeout in milliseconds
  timeout: 20000,
  
  // Default parameters
  defaultParams: {
    temperature: 0.7,
    max_tokens: 256
  }
};

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = vLLMConfig;
}