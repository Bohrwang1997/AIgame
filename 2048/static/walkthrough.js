// Website Walkthrough System
class Walkthrough {
  constructor() {
    this.currentStep = 0;
    this.steps = [];
    this.isActive = false;
    this.overlay = null;
    this.tooltip = null;
  }

  // Check if user is first-time visitor
  static isFirstTimeUser() {
    return !localStorage.getItem('walkthrough_completed');
  }

  // Mark walkthrough as completed
  static markCompleted() {
    localStorage.setItem('walkthrough_completed', 'true');
  }

  // Start the walkthrough
  start(steps) {
    if (this.isActive) return;
    
    this.steps = steps;
    this.currentStep = 0;
    this.isActive = true;
    
    // Disable scrolling
    document.body.classList.add('walkthrough-active');
    
    this.createOverlay();
    this.createTooltip();
    this.showStep(0);
    
    // Add keyboard listeners
    document.addEventListener('keydown', this.handleKeydown.bind(this));
  }

  // Create dark overlay
  createOverlay() {
    this.overlay = document.createElement('div');
    this.overlay.className = 'walkthrough-overlay';
    document.body.appendChild(this.overlay);
  }

  // Create tooltip element
  createTooltip() {
    this.tooltip = document.createElement('div');
    this.tooltip.className = 'walkthrough-tooltip';
    document.body.appendChild(this.tooltip);
    
    // Trigger animation after a small delay
    setTimeout(() => {
      this.tooltip.classList.add('show');
    }, 50);
  }

  // Show specific step
  showStep(stepIndex) {
    if (stepIndex < 0 || stepIndex >= this.steps.length) return;
    
    const step = this.steps[stepIndex];
    const target = document.querySelector(step.element);
    
    if (!target) {
      console.warn(`Walkthrough target not found: ${step.element}`);
      return;
    }

    // Check if target is in viewport and scroll if needed
    this.ensureElementVisible(target, () => {
      // Highlight target element
      this.highlightElement(target);
      
      // Position and show tooltip
      this.showTooltip(step, target);
      
      this.currentStep = stepIndex;
    });
  }

  // Highlight target element
  highlightElement(element) {
    // Remove previous highlights
    document.querySelectorAll('.walkthrough-highlight').forEach(el => {
      el.classList.remove('walkthrough-highlight');
    });
    
    // Add highlight to current element
    element.classList.add('walkthrough-highlight');
  }

  // Show tooltip with content
  showTooltip(step, target) {
    const rect = target.getBoundingClientRect();
    
    this.tooltip.innerHTML = `
      <div class="walkthrough-content">
        <h3>${step.title}</h3>
        <p>${step.content}</p>
        <div class="walkthrough-controls">
          <div class="walkthrough-progress">
            Step ${this.currentStep + 1} of ${this.steps.length}
          </div>
          <div class="walkthrough-buttons">
            ${this.currentStep > 0 ? '<button class="walkthrough-btn walkthrough-prev">Previous</button>' : ''}
            <button class="walkthrough-btn walkthrough-skip">Skip Tour</button>
            ${this.currentStep < this.steps.length - 1 ? '<button class="walkthrough-btn walkthrough-next">Next</button>' : '<button class="walkthrough-btn walkthrough-finish">Finish</button>'}
          </div>
        </div>
      </div>
    `;

    // Force update progress display
    setTimeout(() => {
      const progressEl = this.tooltip.querySelector('.walkthrough-progress');
      if (progressEl) {
        progressEl.textContent = `Step ${this.currentStep + 1} of ${this.steps.length}`;
      }
    }, 10);

    // Position tooltip
    this.positionTooltip(rect);
    
    // Add event listeners to buttons
    this.addTooltipListeners();
  }

  // Position tooltip relative to target
  positionTooltip(targetRect) {
    const tooltip = this.tooltip;
    const windowWidth = window.innerWidth;
    const windowHeight = window.innerHeight;
    const tooltipWidth = 300;
    const tooltipHeight = 200;
    const margin = 20;
    
    // Get fresh target position (after potential scrolling)
    const currentRect = targetRect;
    
    // Default position: below target
    let top = currentRect.bottom + margin;
    let left = currentRect.left + (currentRect.width / 2) - (tooltipWidth / 2);
    let positionClass = '';
    
    // Check if tooltip fits below target within viewport
    if (top + tooltipHeight > windowHeight && currentRect.top - tooltipHeight - margin > 0) {
      // Position above target
      top = currentRect.top - tooltipHeight - margin;
      positionClass = 'position-top';
    }
    
    // Ensure tooltip stays within viewport horizontally
    if (left + tooltipWidth > windowWidth - margin) {
      left = windowWidth - tooltipWidth - margin;
    } else if (left < margin) {
      left = margin;
    }
    
    // Ensure tooltip stays within viewport vertically
    if (top < margin) {
      top = margin;
    } else if (top + tooltipHeight > windowHeight - margin) {
      top = windowHeight - tooltipHeight - margin;
    }
    
    // Apply position and class
    tooltip.style.top = `${Math.max(margin, top)}px`;
    tooltip.style.left = `${left}px`;
    tooltip.className = `walkthrough-tooltip show ${positionClass}`;
  }

  // Add event listeners to tooltip buttons
  addTooltipListeners() {
    const nextBtn = this.tooltip.querySelector('.walkthrough-next');
    const prevBtn = this.tooltip.querySelector('.walkthrough-prev');
    const skipBtn = this.tooltip.querySelector('.walkthrough-skip');
    const finishBtn = this.tooltip.querySelector('.walkthrough-finish');

    if (nextBtn) nextBtn.addEventListener('click', () => this.next());
    if (prevBtn) prevBtn.addEventListener('click', () => this.previous());
    if (skipBtn) skipBtn.addEventListener('click', () => this.end());
    if (finishBtn) finishBtn.addEventListener('click', () => this.end());
  }

  // Navigate to next step
  next() {
    if (this.currentStep < this.steps.length - 1) {
      this.currentStep++;
      this.showStep(this.currentStep);
    }
  }

  // Navigate to previous step
  previous() {
    if (this.currentStep > 0) {
      this.currentStep--;
      this.showStep(this.currentStep);
    }
  }

  // Handle keyboard navigation
  handleKeydown(e) {
    if (!this.isActive) return;
    
    switch(e.key) {
      case 'Escape':
        this.end();
        break;
      case 'ArrowRight':
        e.preventDefault();
        this.next();
        break;
      case 'ArrowLeft':
        e.preventDefault();
        this.previous();
        break;
    }
  }

  // Ensure element is visible in viewport
  ensureElementVisible(element, callback) {
    const rect = element.getBoundingClientRect();
    const windowHeight = window.innerHeight;
    const windowWidth = window.innerWidth;
    
    // Check if element is in viewport
    const isVisible = (
      rect.top >= 0 &&
      rect.left >= 0 &&
      rect.bottom <= windowHeight &&
      rect.right <= windowWidth
    );
    
    if (isVisible) {
      // Element is visible, proceed immediately
      callback();
    } else {
      // Element is not visible, scroll to center it
      this.scrollToElement(element, callback);
    }
  }
  
  // Smooth scroll to element
  scrollToElement(element, callback) {
    const rect = element.getBoundingClientRect();
    const windowHeight = window.innerHeight;
    const windowWidth = window.innerWidth;
    
    // Calculate position to center element in viewport
    const targetTop = window.pageYOffset + rect.top - (windowHeight / 2) + (rect.height / 2);
    const targetLeft = window.pageXOffset + rect.left - (windowWidth / 2) + (rect.width / 2);
    
    // Smooth scroll to position
    window.scrollTo({
      top: Math.max(0, targetTop),
      left: Math.max(0, targetLeft),
      behavior: 'smooth'
    });
    
    // Wait for scroll to complete before showing tooltip
    setTimeout(() => {
      callback();
    }, 600); // Allow time for smooth scroll
  }

  // End walkthrough
  end() {
    this.isActive = false;
    
    // Fade out tooltip before removing
    if (this.tooltip) {
      this.tooltip.classList.remove('show');
      setTimeout(() => {
        if (this.tooltip) {
          this.tooltip.remove();
          this.tooltip = null;
        }
      }, 300);
    }
    
    // Remove overlay with delay
    if (this.overlay) {
      setTimeout(() => {
        if (this.overlay) {
          this.overlay.remove();
          this.overlay = null;
        }
        // Re-enable scrolling after overlay is removed
        document.body.classList.remove('walkthrough-active');
      }, 300);
    }
    
    // Remove highlights
    document.querySelectorAll('.walkthrough-highlight').forEach(el => {
      el.classList.remove('walkthrough-highlight');
    });
    
    // Remove keyboard listener
    document.removeEventListener('keydown', this.handleKeydown.bind(this));
    
    // Mark as completed
    Walkthrough.markCompleted();
  }
}