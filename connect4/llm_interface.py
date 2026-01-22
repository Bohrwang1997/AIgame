import os
import requests
import json
import time
from typing import Dict, Any, Optional, Tuple, List

class LLMInterface:
    """Interface for communicating with LLM APIs"""
    
    def __init__(self, model="gemma3:latest", use_tunnel=False, tunnel_port=11434):
        """
        Initialize the LLM interface for Ollama
        
        Args:
            model: Model to use (any model available in Ollama)
            use_tunnel: Whether to use SSH tunnel for connection
            tunnel_port: Local port for SSH tunnel (default: 11434)
        """
        self.timeout = 90  # Timeout in seconds (90 seconds)
        self.conversation_history = []
        
        # Configure API endpoint based on tunnel settings
        if use_tunnel:
            # Use the SSH tunnel to connect to Ollama
            self.api_endpoint = f"http://localhost:{tunnel_port}/api/chat"
            self.tags_endpoint = f"http://localhost:{tunnel_port}/api/tags"
            print(f"Using SSH tunnel on port {tunnel_port} to connect to Ollama")
        else:
            # Default local connection
            self.api_endpoint = "https://ollama.ai4future.website/api/chat"
            self.tags_endpoint = "https://ollama.ai4future.website/api/tags"
            
        # Model-specific settings
        self.model = model
        
        # Default settings for all models
        self.default_settings = {
            "temperature": 0.7,
            "num_predict": -1,  # Unlimited tokens
            "options": {}
        }
        
        # Fallback settings for models that return incomplete responses
        self.fallback_settings = {
            "temperature": 0.5,
            "num_predict": 100,  # Limit token generation
            "options": {}  # No special stop tokens needed
        }
        
        # Track models that have returned incomplete responses
        self.problematic_models = set()
        
        # All models can use thinking tags in their responses
        self.supports_thinking = True
        
        # Dynamically get available models from Ollama
        self.supported_models = self.get_available_models()
        
        # Fallback models if we can't get the list from Ollama
        self.fallback_models = ["gemma3:latest", "qwen3:latest", "deepseek-r1:8b"]
        
        # If no models found, use fallback list
        if not self.supported_models:
            self.supported_models = self.fallback_models
            print("Warning: Could not retrieve models from Ollama. Using fallback model list.")
        
        # Set the model, defaulting to gemma3:latest if specified model not available
        if model in self.supported_models:
            self.model = model
        else:
            default_model = "gemma3:latest"
            print(f"Warning: Model {model} not available. Using {default_model} instead.")
            self.model = default_model
    
    def get_response(self, prompt: str) -> Tuple[str, Dict]:
        """
        Get a response from Ollama using Chat API
        
        Args:
            prompt: The prompt to send to the LLM
            
        Returns:
            Tuple of (response_text, full_response_data)
        """
        start_time = time.time()
        print(f"Requesting response from {self.model} at {start_time}")

        # Add the new prompt to conversation history
        self.conversation_history.append({"role": "user", "content": prompt})
        
        try:
            # Prepare request data for chat API
            request_data = {
                "model": self.model,
                "messages": self.conversation_history,
                "stream": False
            }
            
            # Only enable thinking mode for models that officially support it
            if self.model in ["deepseek-r1:latest", "deepseek-r1:8b", "qwen3:latest"] and self.model not in self.problematic_models:
                # Enable thinking mode only for supported models
                request_data["think"] = True
            
            # Use fallback settings if this model has previously returned incomplete responses
            if self.model in self.problematic_models:
                print(f"Using restricted settings for {self.model} due to previous incomplete responses")
                settings = self.fallback_settings
            else:
                # Otherwise use default settings
                settings = self.default_settings
            
            # Apply settings
            request_data["options"] = {
                "temperature": settings["temperature"],
                "num_predict": settings["num_predict"]
            }
            
            # Add any additional options
            for key, value in settings["options"].items():
                request_data["options"][key] = value
            
            # Call Ollama Chat API with timeout
            response = requests.post(
                self.api_endpoint,
                json=request_data,
                timeout=self.timeout
            )
            
            end_time = time.time()
            duration = end_time - start_time
            print(f"Response received in {duration:.2f} seconds")
            
            if response.status_code == 200:
                response_data = response.json()
                
                # Log the full response from Ollama API
                print("Full Ollama API response:")
                print(json.dumps(response_data, indent=2))
                
                # Check if response is complete
                is_done = response_data.get("done", True)  # Default to True if not present
                
                # Extract response content
                response_content = response_data.get("message", {}).get("content", "")
                
                # Handle incomplete responses from any model
                if not is_done:
                    print(f"Warning: Incomplete response from {self.model} (done=false)")
                    
                    # Add this model to the problematic models set for future requests
                    self.problematic_models.add(self.model)
                    
                    # Increment retry count for this model
                    if not hasattr(self, 'model_retry_counts'):
                        self.model_retry_counts = {}
                    
                    self.model_retry_counts[self.model] = self.model_retry_counts.get(self.model, 0) + 1
                    retry_count = self.model_retry_counts[self.model]
                    
                    print(f"Added {self.model} to problematic models list. Retry count: {retry_count}")
                    
                    # After 3 retries, terminate with error
                    if retry_count >= 3:
                        error_msg = f"Model {self.model} failed to provide a complete response after {retry_count} attempts. Game terminated."
                        print(f"ERROR: {error_msg}")
                        return "ERROR", {
                            "error": error_msg,
                            "duration": duration,
                            "model": self.model,
                            "status": "failed_repeatedly",
                            "terminate_game": True
                        }
                    
                    # For incomplete responses, return a special status to trigger a retry without thinking option
                    return "RETRY", {
                        "error": f"Incomplete response from {self.model}",
                        "duration": duration,
                        "model": self.model,
                        "status": "incomplete",
                        "retry": True
                    }
                
                # Add assistant response to conversation history
                self.conversation_history.append({"role": "assistant", "content": response_content})
                
                # Extract thinking process if available (from <think> tags in response)
                thinking = ""
                response_content_str = response_content
                
                # Log the raw response for debugging
                print(f"Raw response content: {response_content_str}")
                
                if "<think>" in response_content_str:
                    import re
                    # Handle potentially incomplete thinking tags
                    if "</think>" in response_content_str:
                        think_match = re.search(r"<think>([\s\S]*?)</think>", response_content_str)
                        if think_match:
                            # Extract thinking content and clean it
                            thinking = think_match.group(1).strip()
                            # Log the extracted thinking content
                            print(f"Extracted thinking content: {thinking}")
                            # Remove all newlines (single or multiple)
                            thinking = re.sub(r'\n+', ' ', thinking)
                            # Remove thinking tags from the response content
                            response_content = response_content_str.replace(think_match.group(0), "").strip()
                    else:
                        # Handle case where </think> tag is missing
                        think_match = re.search(r"<think>([\s\S]*)", response_content_str)
                        if think_match:
                            # Extract thinking content and clean it
                            thinking = think_match.group(1).strip()
                            # Log the extracted thinking content
                            print(f"Extracted thinking content (incomplete tag): {thinking}")
                            # Remove all newlines (single or multiple)
                            thinking = re.sub(r'\n+', ' ', thinking)
                            # Remove incomplete thinking section
                            response_content = response_content_str.replace(f"<think>{thinking}", "").strip()
                
                # Clean the final response content by removing newlines
                response_content = re.sub(r'\n+', ' ', response_content)
                
                return response_content, {
                    "response": response_content,
                    "thinking": thinking,
                    "duration": duration,
                    "model": self.model,
                    "status": "success"
                }
            else:
                print(f"Error from Ollama API: {response.text}")
                # Provide a fallback response for game to continue
                fallback = self._get_fallback_response()
                return fallback, {
                    "error": response.text,
                    "duration": duration,
                    "model": self.model,
                    "status": "error",
                    "status_code": response.status_code,
                    "fallback": True
                }
        except requests.exceptions.Timeout:
            duration = time.time() - start_time
            print(f"Timeout after {duration:.2f} seconds when calling Ollama API")
            # Provide a fallback response for game to continue
            fallback = self._get_fallback_response()
            return fallback, {
                "error": "Request timed out",
                "duration": duration,
                "model": self.model,
                "status": "timeout",
                "fallback": True
            }
        except Exception as e:
            duration = time.time() - start_time
            print(f"Exception when calling Ollama API: {e}")
            # Provide a fallback response for game to continue
            fallback = self._get_fallback_response()
            return fallback, {
                "error": str(e),
                "duration": duration,
                "model": self.model,
                "status": "exception",
                "fallback": True
            }
    
    def reset_conversation(self):
        """Reset the conversation history"""
        self.conversation_history = []
        print(f"Conversation history reset for {self.model}")
    
    def _get_fallback_response(self) -> str:
        """Get a fallback response when the LLM fails"""
        # For Connect 4, we need a column number (0-6)
        import random
        return str(random.randint(0, 6))
    
    def get_available_models(self):
        """Get list of available models from Ollama"""
        try:
            response = requests.get(self.tags_endpoint, timeout=5)
            if response.status_code == 200:
                models = response.json().get("models", [])
                return [model["name"] for model in models]
            else:
                return self.fallback_models if hasattr(self, 'fallback_models') else ["gemma3:latest", "qwen3:latest", "deepseek-r1:8b"]
        except Exception as e:
            print(f"Error fetching models from Ollama: {e}")
            return self.fallback_models if hasattr(self, 'fallback_models') else ["gemma3:latest", "qwen3:latest", "deepseek-r1:8b"]
            
    def refresh_models(self):
        """Refresh the list of available models from Ollama"""
        self.supported_models = self.get_available_models()
        return self.supported_models