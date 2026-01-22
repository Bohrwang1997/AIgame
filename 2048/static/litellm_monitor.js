// LiteLLM Monitoring for Ollama LLM calls
class LiteLLMMonitor {
  constructor(options = {}) {
    this.apiKey = options.apiKey || null;
    this.callbackUrl = options.callbackUrl || "http://localhost:4000/api/callback";
    this.enabled = options.enabled !== false;
    this.verbose = options.verbose !== false;
    this.userId = options.userId || "anonymous";
    this.sessionId = this.generateSessionId();
    this.metadata = options.metadata || {};
    
    // Initialize tracking metrics
    this.metrics = {
      totalCalls: 0,
      totalTokens: 0,
      totalLatency: 0,
      successfulCalls: 0,
      failedCalls: 0
    };
    
    if (this.verbose) {
      console.log("LiteLLM Monitor initialized", this.enabled ? "enabled" : "disabled");
    }
  }
  
  // Generate a unique session ID
  generateSessionId() {
    return 'session_' + Math.random().toString(36).substring(2, 15) + 
           Math.random().toString(36).substring(2, 15);
  }
  
  // Track an LLM call
  async trackEvent(eventData) {
    if (!this.enabled) return null;
    
    try {
      // Update local metrics
      this.metrics.totalCalls++;
      if (eventData.success) {
        this.metrics.successfulCalls++;
      } else {
        this.metrics.failedCalls++;
      }
      
      if (eventData.latency) {
        this.metrics.totalLatency += eventData.latency;
      }
      
      // Estimate tokens if available
      if (eventData.promptText && eventData.responseText) {
        const estimatedTokens = this.estimateTokenCount(eventData.promptText, eventData.responseText);
        this.metrics.totalTokens += estimatedTokens;
        eventData.estimatedTokens = estimatedTokens;
      }
      
      // Prepare callback data
      const callbackData = {
        call_type: "llm",
        model: eventData.model || "unknown",
        user_id: this.userId,
        session_id: this.sessionId,
        call_id: eventData.callId || `call_${Date.now()}`,
        start_time: eventData.startTime || Date.now(),
        end_time: eventData.endTime || Date.now(),
        latency: eventData.latency || 0,
        input: {
          prompt: eventData.promptText || "",
          messages: eventData.messages || []
        },
        output: {
          content: eventData.responseText || "",
          thinking: eventData.thinking || ""
        },
        metadata: {
          ...this.metadata,
          ...eventData.metadata,
          application: "2048_game",
          success: eventData.success,
          error: eventData.error || null,
          estimated_tokens: eventData.estimatedTokens || 0
        }
      };
      
      // Send to LiteLLM callback endpoint if API key is provided
      if (this.apiKey) {
        return this.sendCallback(callbackData);
      } else {
        // Just log locally if no API key
        if (this.verbose) {
          console.log("LiteLLM event tracked locally (no API key):", callbackData);
        }
        return callbackData;
      }
    } catch (error) {
      console.error("Error tracking LiteLLM event:", error);
      return null;
    }
  }
  
  // Send data to LiteLLM callback endpoint
  async sendCallback(data) {
    try {
      const response = await fetch(this.callbackUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${this.apiKey}`
        },
        body: JSON.stringify(data)
      });
      
      if (!response.ok) {
        throw new Error(`LiteLLM callback failed: ${response.status}`);
      }
      
      const result = await response.json();
      if (this.verbose) {
        console.log("LiteLLM callback sent successfully:", result);
      }
      return result;
    } catch (error) {
      console.error("Error sending LiteLLM callback:", error);
      return null;
    }
  }
  
  // Very simple token estimation (not accurate but gives a rough estimate)
  estimateTokenCount(prompt, response) {
    // Rough estimate: ~4 chars per token for English text
    const promptTokens = Math.ceil(prompt.length / 4);
    const responseTokens = Math.ceil(response.length / 4);
    return promptTokens + responseTokens;
  }
  
  // Get current metrics
  getMetrics() {
    const avgLatency = this.metrics.totalCalls > 0 ? 
      this.metrics.totalLatency / this.metrics.totalCalls : 0;
    
    return {
      ...this.metrics,
      avgLatency: avgLatency.toFixed(2)
    };
  }
  
  // Reset metrics
  resetMetrics() {
    this.metrics = {
      totalCalls: 0,
      totalTokens: 0,
      totalLatency: 0,
      successfulCalls: 0,
      failedCalls: 0
    };
  }
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = LiteLLMMonitor;
}