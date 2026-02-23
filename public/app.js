// ============================================
// CONFIGURATION
// ============================================
const CONFIG = {
  // Set to false for production/beta to hide console debug output
  DEBUG_MODE: false
};

// DOM Elements
const chatContainer = document.getElementById('chatContainer');
const userInput = document.getElementById('userInput');
const sendBtn = document.getElementById('sendBtn');
const syncBtn = document.getElementById('syncBtn');
const lastSyncEl = document.getElementById('lastSync');
const budgetFill = document.getElementById('budgetFill');
const budgetRemaining = document.getElementById('budgetRemaining');
const resetBudgetBtn = document.getElementById('resetBudgetBtn');

// State
let isProcessing = false;
let conversationHistory = [];

// Session totals for console logging
let sessionStats = {
  totalCost: 0,
  totalInputTokens: 0,
  totalOutputTokens: 0,
  totalRequests: 0
};

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  setupEventListeners();
  loadLastSync();
  loadBudget();
});

// Event Listeners
function setupEventListeners() {
  // Send message
  sendBtn.addEventListener('click', sendMessage);
  
  userInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  // Auto-resize textarea
  userInput.addEventListener('input', autoResizeTextarea);

  // Sync button
  syncBtn.addEventListener('click', syncVehicles);

  // Suggestion buttons
  document.querySelectorAll('.suggestion').forEach(btn => {
    btn.addEventListener('click', () => {
      userInput.value = btn.dataset.query;
      sendMessage();
    });
  });

  // Reset budget button
  resetBudgetBtn.addEventListener('click', resetBudget);
}

// Auto-resize textarea
function autoResizeTextarea() {
  userInput.style.height = 'auto';
  userInput.style.height = Math.min(userInput.scrollHeight, 200) + 'px';
}

// Load and display budget
async function loadBudget() {
  try {
    const response = await fetch('/api/competitor/budget');
    const data = await response.json();
    updateBudgetDisplay(data);
  } catch (error) {
    console.error('Failed to load budget:', error);
  }
}

// Reset budget
async function resetBudget() {
  try {
    const response = await fetch('/api/competitor/budget/reset', { method: 'POST' });
    const data = await response.json();
    updateBudgetDisplay(data);
  } catch (error) {
    console.error('Failed to reset budget:', error);
  }
}

// Update budget display
function updateBudgetDisplay(data) {
  const remaining = data.remaining || 0;
  const total = data.totalBudget || 5;
  const percentage = (remaining / total) * 100;
  
  budgetRemaining.textContent = `£${remaining.toFixed(2)}`;
  budgetFill.style.width = `${percentage}%`;
  
  // Update color based on level
  budgetFill.classList.remove('low', 'critical');
  if (percentage <= 20) {
    budgetFill.classList.add('critical');
  } else if (percentage <= 50) {
    budgetFill.classList.add('low');
  }
}

// Load last sync time
async function loadLastSync() {
  try {
    const response = await fetch('/api/stats');
    const data = await response.json();
    if (data.lastSync) {
      lastSyncEl.textContent = `Last sync: ${new Date(data.lastSync).toLocaleString()}`;
    }
  } catch (error) {
    console.error('Failed to load stats:', error);
  }
}

// Sync vehicles from ALL dealerships
async function syncVehicles() {
  syncBtn.disabled = true;
  const originalContent = syncBtn.innerHTML;
  syncBtn.innerHTML = '<span class="spinning">↻</span> Syncing...';

  try {
    const response = await fetch('/api/sync/all', {
      method: 'POST'
    });
    const data = await response.json();
    
    if (data.success) {
      lastSyncEl.textContent = `Last sync: ${new Date().toLocaleString()}`;
      addAssistantResponse({
        type: 'text',
        message: `✅ Sync complete! ${data.totalVehicles} vehicles synced from ${data.totalDealerships} dealerships.`
      });
    } else {
      throw new Error(data.error);
    }
  } catch (error) {
    console.error('Sync failed:', error);
    addAssistantResponse({
      type: 'text',
      message: `❌ Sync failed: ${error.message}`
    });
  } finally {
    syncBtn.disabled = false;
    syncBtn.innerHTML = originalContent;
  }
}

// Send message
async function sendMessage() {
  const message = userInput.value.trim();
  if (!message || isProcessing) return;

  isProcessing = true;
  userInput.value = '';
  autoResizeTextarea();

  // Add user message to chat
  addUserMessage(message);

  // Show typing indicator
  const typingIndicator = showTypingIndicator();

  try {
    const response = await processQuery(message);
    removeTypingIndicator(typingIndicator);
    await addAssistantResponse(response);
  } catch (error) {
    console.error('Error processing query:', error);
    removeTypingIndicator(typingIndicator);
    
    // Show user-friendly error messages
    let userMessage = "Sorry, something went wrong. Please try again.";
    
    if (error.message.includes('rate_limit') || error.message.includes('429')) {
      userMessage = "I'm receiving too many requests right now. Please wait a moment and try again.";
    } else if (error.message.includes('timeout') || error.message.includes('network')) {
      userMessage = "There was a connection issue. Please check your internet and try again.";
    } else if (error.message.includes('401') || error.message.includes('403')) {
      userMessage = "There's an authentication issue. Please contact support.";
    }
    
    await addAssistantResponse({
      type: 'text',
      message: userMessage
    });
  } finally {
    isProcessing = false;
  }
}

// Process query using Claude AI
async function processQuery(query) {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      message: query,
      conversationHistory: conversationHistory
    })
  });

  if (!response.ok) {
    const error = await response.json();
    // Use userMessage from server if provided, otherwise use generic error
    throw new Error(error.userMessage || error.error || 'Failed to process query');
  }

  const data = await response.json();
  
  // Update conversation history for context
  conversationHistory = data.conversationHistory;
  
  // Keep history manageable (last 10 exchanges)
  if (conversationHistory.length > 20) {
    conversationHistory = conversationHistory.slice(-20);
  }

  // Log debug info to console
  if (data.debug) {
    logDebugToConsole(query, data.debug);
  }

  // Refresh budget display (in case competitor tools were used)
  loadBudget();

  return { 
    type: 'text', 
    message: data.message,
    screenshots: data.screenshots || []
  };
}

// Debug - Log to Console (only when DEBUG_MODE is true)
function logDebugToConsole(query, debug) {
  // Always update session totals (for internal tracking)
  sessionStats.totalCost += debug.estimatedCost || 0;
  sessionStats.totalInputTokens += debug.totalInputTokens || 0;
  sessionStats.totalOutputTokens += debug.totalOutputTokens || 0;
  sessionStats.totalRequests += 1;
  
  // Always log AI cost to console
  console.log(`💰 AI Cost: £${(debug.estimatedCost || 0).toFixed(4)} | Sonnet | Chat query (${debug.apiCalls?.length || 1} API calls) | ${(debug.totalInputTokens || 0).toLocaleString()} in / ${(debug.totalOutputTokens || 0).toLocaleString()} out tokens | Session total: £${sessionStats.totalCost.toFixed(4)}`);

  // Skip verbose debug output if debug mode is off
  if (!CONFIG.DEBUG_MODE) return;

  console.group(`🔍 Query: "${query}"`);
  console.log(`⏰ Time: ${new Date(debug.timestamp).toLocaleTimeString()}`);
  console.log(`💰 Cost: £${(debug.estimatedCost || 0).toFixed(4)}`);
  console.log(`📊 Tokens: ${debug.totalInputTokens || 0} in / ${debug.totalOutputTokens || 0} out`);
  
  if (debug.apiCalls && debug.apiCalls.length > 0) {
    debug.apiCalls.forEach((call, index) => {
      console.group(`📡 API Call ${index + 1}: ${call.type}`);
      
      if (call.toolExecutions && call.toolExecutions.length > 0) {
        console.group('🔧 Tool Executions');
        call.toolExecutions.forEach(tool => {
          console.log(`Tool: ${tool.name}`);
          console.log('Input:', tool.input);
          console.log('Output:', tool.output);
        });
        console.groupEnd();
      }
      
      console.group('📤 Request');
      console.log(call.request);
      console.groupEnd();
      
      console.group('📥 Response');
      console.log(call.response);
      console.groupEnd();
      
      console.groupEnd();
    });
  }
  
  console.group('📈 Session Totals');
  console.log(`Total Cost: $${sessionStats.totalCost.toFixed(6)}`);
  console.log(`Total Tokens: ${sessionStats.totalInputTokens} in / ${sessionStats.totalOutputTokens} out`);
  console.log(`Total Requests: ${sessionStats.totalRequests}`);
  console.groupEnd();
  
  console.groupEnd();
}

// Add user message to chat
function addUserMessage(message) {
  const messageDiv = document.createElement('div');
  messageDiv.className = 'message message-user';
  messageDiv.innerHTML = `<div class="message-content">${escapeHtml(message)}</div>`;
  chatContainer.appendChild(messageDiv);
  scrollToBottom();
}

// Add assistant response with rich content
async function addAssistantResponse(response) {
  console.log('addAssistantResponse called with type:', response.type);
  const messageDiv = document.createElement('div');
  messageDiv.className = 'message message-assistant';
  
  let content = '<div class="message-content">';
  
  if (response.type === 'text') {
    console.log('Processing text response, message length:', response.message?.length);
    // Format Claude's response - convert markdown-style formatting to HTML
    let formattedMessage = formatMessage(response.message);
    console.log('After formatMessage, checking for stock IDs...');
    
    // Auto-inject vehicle galleries for stock IDs mentioned in the response
    formattedMessage = await injectVehicleGalleries(formattedMessage);
    console.log('After injectVehicleGalleries');
    
    content += formattedMessage;
    
    // Add screenshot gallery if there are screenshots
    if (response.screenshots && response.screenshots.length > 0) {
      content += '<div class="screenshot-gallery">';
      content += '<p class="screenshot-gallery-label">📸 Screenshots from this search:</p>';
      content += '<div class="screenshot-grid">';
      response.screenshots.forEach((screenshot, index) => {
        const label = screenshot.label || screenshot.tool || `Screenshot ${index + 1}`;
        content += `
          <div class="screenshot-thumbnail" onclick="openScreenshotModal('${screenshot.path}')">
            <img src="${screenshot.path}" alt="${label}" loading="lazy">
            <span class="screenshot-label">${label}</span>
          </div>
        `;
      });
      content += '</div></div>';
    }
  } else if (response.type === 'stats') {
    content += renderStats(response.data);
  } else if (response.type === 'vehicles') {
    if (response.count === 0) {
      content += '<p>I couldn\'t find any vehicles matching your criteria. Try broadening your search.</p>';
    } else {
      content += `<p>Found ${response.count} vehicle${response.count !== 1 ? 's' : ''}:</p>`;
      content += renderVehicleResults(response.data);
    }
  }
  
  content += '</div>';
  messageDiv.innerHTML = content;
  chatContainer.appendChild(messageDiv);
  scrollToBottom();
}

// Open screenshot in modal
function openScreenshotModal(imagePath) {
  // Create modal if it doesn't exist
  let modal = document.getElementById('screenshotModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'screenshotModal';
    modal.className = 'screenshot-modal';
    modal.innerHTML = `
      <span class="screenshot-modal-close">&times;</span>
      <div class="screenshot-modal-content">
        <img src="" alt="Screenshot" id="screenshotModalImg">
      </div>
      <div class="screenshot-modal-hint">Scroll down to see more • Click anywhere to close</div>
    `;
    document.body.appendChild(modal);
    
    // Close on click outside image or on X
    modal.addEventListener('click', (e) => {
      if (e.target === modal || 
          e.target.className === 'screenshot-modal-close' ||
          e.target.className === 'screenshot-modal-content') {
        modal.style.display = 'none';
        document.body.style.overflow = ''; // Restore body scroll
      }
    });
    
    // Close on Escape key
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.style.display === 'block') {
        modal.style.display = 'none';
        document.body.style.overflow = '';
      }
    });
  }
  
  // Set image and show modal
  const modalContent = modal.querySelector('.screenshot-modal-content');
  document.getElementById('screenshotModalImg').src = imagePath;
  modal.style.display = 'block';
  document.body.style.overflow = 'hidden'; // Prevent body scroll
  
  // Scroll to top of the modal content
  modalContent.scrollTop = 0;
}

// Format Claude's message with basic markdown support
function formatMessage(text) {
  // First, extract and protect gallery syntax before any other processing
  const galleryPlaceholders = [];
  let formatted = text.replace(/\[GALLERY:\s*([^\]]+)\]/g, (match, urlList) => {
    const placeholder = `__GALLERY_PLACEHOLDER_${galleryPlaceholders.length}__`;
    const urls = urlList.split(',').map(u => u.trim()).filter(u => u);
    galleryPlaceholders.push(urls);
    return placeholder;
  });

  // Extract and protect markdown links before escaping
  const linkPlaceholders = [];
  formatted = formatted.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (match, linkText, url) => {
    const placeholder = `__LINK_PLACEHOLDER_${linkPlaceholders.length}__`;
    linkPlaceholders.push({ text: linkText, url: url });
    return placeholder;
  });
  
  // Extract and protect markdown images before escaping
  const imagePlaceholders = [];
  formatted = formatted.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (match, altText, url) => {
    const placeholder = `__IMAGE_PLACEHOLDER_${imagePlaceholders.length}__`;
    imagePlaceholders.push({ alt: altText, url: url });
    return placeholder;
  });
  
  // Extract and protect markdown tables before escaping
  const tablePlaceholders = [];
  formatted = formatted.replace(/(\|.+\|[\r\n]+\|[-:\s|]+\|[\r\n]+((\|.+\|[\r\n]*)+))/g, (match) => {
    const placeholder = `__TABLE_PLACEHOLDER_${tablePlaceholders.length}__`;
    tablePlaceholders.push(match);
    return placeholder;
  });
  
  // Now escape HTML
  formatted = escapeHtml(formatted);
  
  // Restore galleries as scrollable image strips
  galleryPlaceholders.forEach((urls, index) => {
    const placeholder = `__GALLERY_PLACEHOLDER_${index}__`;
    const galleryHtml = `
      <div class="vehicle-gallery">
        ${urls.map((url, i) => {
          const safeUrl = url.replace(/"/g, '&quot;');
          return `
            <div class="vehicle-gallery-item" onclick="window.open('${safeUrl}', '_blank')">
              <img src="${safeUrl}" alt="Vehicle photo ${i + 1}" loading="lazy">
              ${i === 0 && urls.length > 1 ? `<span class="vehicle-gallery-counter">${urls.length} photos</span>` : ''}
            </div>
          `;
        }).join('')}
      </div>
    `;
    formatted = formatted.replace(placeholder, galleryHtml);
  });

  // Restore links as actual HTML links
  linkPlaceholders.forEach((link, index) => {
    const placeholder = `__LINK_PLACEHOLDER_${index}__`;
    const safeUrl = link.url.replace(/"/g, '&quot;');
    const safeText = escapeHtml(link.text);
    formatted = formatted.replace(placeholder, `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${safeText}</a>`);
  });
  
  // Restore images as thumbnails that expand on click
  imagePlaceholders.forEach((img, index) => {
    const placeholder = `__IMAGE_PLACEHOLDER_${index}__`;
    const safeUrl = img.url.replace(/"/g, '&quot;');
    const safeAlt = escapeHtml(img.alt);
    formatted = formatted.replace(placeholder, `
      <div class="screenshot-thumbnail">
        <img src="${safeUrl}" alt="${safeAlt}" onclick="window.open('${safeUrl}', '_blank')" title="Click to view full size">
        <span class="screenshot-label">📷 ${safeAlt || 'Screenshot'} (click to expand)</span>
      </div>
    `);
  });
  
  // Restore tables as HTML tables
  tablePlaceholders.forEach((table, index) => {
    const placeholder = `__TABLE_PLACEHOLDER_${index}__`;
    const htmlTable = convertMarkdownTableToHtml(table);
    formatted = formatted.replace(placeholder, htmlTable);
  });
  
  // Convert line breaks to <br> or <p>
  formatted = formatted.split('\n\n').map(para => `<p>${para}</p>`).join('');
  formatted = formatted.replace(/\n/g, '<br>');
  
  // Headers: ## text
  formatted = formatted.replace(/<p>### (.+?)<\/p>/g, '<h4>$1</h4>');
  formatted = formatted.replace(/<p>## (.+?)<\/p>/g, '<h3>$1</h3>');
  formatted = formatted.replace(/<p># (.+?)<\/p>/g, '<h2>$1</h2>');
  
  // Also handle headers with <br> instead of </p>
  formatted = formatted.replace(/### (.+?)<br>/g, '<h4>$1</h4>');
  formatted = formatted.replace(/## (.+?)<br>/g, '<h3>$1</h3>');
  formatted = formatted.replace(/# (.+?)<br>/g, '<h2>$1</h2>');
  
  // Bold: **text** or __text__
  formatted = formatted.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  formatted = formatted.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  
  // Italic: *text* or _text_ (but not inside words)
  formatted = formatted.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  
  // Stock IDs - make them stand out and add a marker class for gallery injection
  formatted = formatted.replace(/stock\s*(?:ID|id)?\s*#?(\d+)/gi, '<strong class="stock-id" data-stock-id="$1">Stock #$1</strong>');
  
  // Clean up empty paragraphs
  formatted = formatted.replace(/<p>\s*<\/p>/g, '');
  
  return formatted;
}

// Inject vehicle image galleries after stock IDs in the message
async function injectVehicleGalleries(html) {
  // Find all stock IDs mentioned in the message
  const stockIdMatches = html.match(/data-stock-id="(\d+)"/g);
  
  if (!stockIdMatches) return html;
  
  // Extract unique stock IDs
  const stockIds = [...new Set(stockIdMatches.map(m => m.match(/\d+/)[0]))];
  
  // Limit to first 5 vehicles to avoid too many requests
  const limitedStockIds = stockIds.slice(0, 5);
  
  // Fetch images for each stock ID
  const imagePromises = limitedStockIds.map(async (stockId) => {
    try {
      const response = await fetch(`/api/vehicles/${stockId}/images`);
      if (!response.ok) return { stockId, images: [] };
      const data = await response.json();
      return { stockId, images: data.images || [] };
    } catch (e) {
      console.error(`Failed to fetch images for stock ${stockId}:`, e);
      return { stockId, images: [] };
    }
  });
  
  const results = await Promise.all(imagePromises);
  
  // Create a map of stockId -> gallery HTML
  const galleryMap = {};
  results.forEach(({ stockId, images }) => {
    if (images.length > 0) {
      galleryMap[stockId] = createGalleryHtml(images);
    }
  });
  
  // Inject galleries after each stock ID's </strong> tag
  Object.keys(galleryMap).forEach(stockId => {
    const pattern = new RegExp(
      `(<strong class="stock-id" data-stock-id="${stockId}">Stock #${stockId}</strong>)`,
      'g'
    );
    html = html.replace(pattern, `$1${galleryMap[stockId]}`);
  });
  
  return html;
}

// Create gallery HTML from array of image URLs
function createGalleryHtml(images) {
  if (!images || images.length === 0) return '';
  
  const imageItems = images.slice(0, 10).map((url, i) => {
    const safeUrl = url.replace(/"/g, '&quot;');
    return `
      <div class="vehicle-gallery-item" onclick="window.open('${safeUrl}', '_blank')">
        <img src="${safeUrl}" alt="Vehicle photo ${i + 1}" loading="lazy">
        ${i === 0 && images.length > 1 ? `<span class="vehicle-gallery-counter">${images.length} photos</span>` : ''}
      </div>
    `;
  }).join('');
  
  return `<div class="vehicle-gallery">${imageItems}</div>`;
}

// Convert markdown table to HTML table
function convertMarkdownTableToHtml(markdownTable) {
  const lines = markdownTable.trim().split('\n').filter(line => line.trim());
  
  if (lines.length < 2) return escapeHtml(markdownTable);
  
  let html = '<table class="comparison-table">';
  
  lines.forEach((line, index) => {
    // Skip separator row (|---|---|)
    if (line.match(/^\|[\s\-:|]+\|$/)) return;
    
    const cells = line.split('|')
      .filter((cell, i, arr) => i > 0 && i < arr.length - 1) // Remove empty first/last from split
      .map(cell => cell.trim());
    
    if (cells.length === 0) return;
    
    const isHeader = index === 0;
    const tag = isHeader ? 'th' : 'td';
    
    html += '<tr>';
    cells.forEach(cell => {
      // Check if cell contains a link placeholder and handle it
      let cellContent = escapeHtml(cell);
      // Restore any link placeholders that might be in cells
      cellContent = cellContent.replace(/__LINK_PLACEHOLDER_(\d+)__/g, (match, idx) => {
        return match; // Keep placeholder, it will be replaced later
      });
      html += `<${tag}>${cellContent}</${tag}>`;
    });
    html += '</tr>';
  });
  
  html += '</table>';
  return html;
}

// Show typing indicator
function showTypingIndicator() {
  const indicator = document.createElement('div');
  indicator.className = 'message message-assistant typing-indicator';
  indicator.innerHTML = `
    <div class="message-content">
      <div class="typing-status">
        <span class="dot"></span>
        <span class="dot"></span>
        <span class="dot"></span>
        <span class="status-text">Thinking...</span>
      </div>
    </div>
  `;
  chatContainer.appendChild(indicator);
  scrollToBottom();
  return indicator;
}

// Update typing indicator with status message
function updateTypingStatus(indicator, statusText) {
  if (indicator) {
    const statusEl = indicator.querySelector('.status-text');
    if (statusEl) {
      statusEl.textContent = statusText;
    }
  }
}

// Remove typing indicator
function removeTypingIndicator(indicator) {
  if (indicator && indicator.parentNode) {
    indicator.parentNode.removeChild(indicator);
  }
}

// Scroll to bottom of chat
function scrollToBottom() {
  chatContainer.scrollTop = chatContainer.scrollHeight;
}

// Render stats
function renderStats(stats) {
  let html = '<div class="stats-grid">';
  
  html += `
    <div class="stat-card">
      <div class="stat-value">${stats.totalVehicles || 0}</div>
      <div class="stat-label">Total Vehicles</div>
    </div>
  `;
  
  if (stats.priceRange) {
    html += `
      <div class="stat-card">
        <div class="stat-value">£${Math.round(stats.priceRange.avgPrice || 0).toLocaleString()}</div>
        <div class="stat-label">Average Price</div>
      </div>
    `;
  }
  
  html += `
    <div class="stat-card">
      <div class="stat-value">${stats.lowImageCount || 0}</div>
      <div class="stat-label">Low Images (&lt;5)</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${stats.missingDescription || 0}</div>
      <div class="stat-label">No Description</div>
    </div>
  `;
  
  html += '</div>';
  
  // Lifecycle breakdown
  if (stats.byLifecycleState && stats.byLifecycleState.length > 0) {
    html += '<p style="margin-top: 16px;"><strong>By Status:</strong> ';
    html += stats.byLifecycleState.map(s => `${s.lifecycle_state}: ${s.count}`).join(', ');
    html += '</p>';
  }
  
  // Top manufacturers
  if (stats.byManufacturer && stats.byManufacturer.length > 0) {
    html += '<p><strong>Top Manufacturers:</strong> ';
    html += stats.byManufacturer.slice(0, 5).map(m => `${m.manufacturer || 'Unknown'}: ${m.count}`).join(', ');
    html += '</p>';
  }
  
  return html;
}

// Render vehicle results
function renderVehicleResults(vehicles) {
  let html = '<div class="vehicle-results">';
  
  for (const vehicle of vehicles.slice(0, 20)) {
    // Parse images - handle both string and array formats
    let images = [];
    if (vehicle.images) {
      try {
        images = typeof vehicle.images === 'string' ? JSON.parse(vehicle.images) : vehicle.images;
      } catch (e) {
        images = [];
      }
    }
    const imageUrl = images[0] || '';
    const title = `${vehicle.manufacturer || ''} ${vehicle.model || ''}`.trim() || 'Unknown Vehicle';
    
    html += `
      <div class="vehicle-card">
        ${imageUrl ? `
          <div class="vehicle-image">
            <img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(title)}" loading="lazy">
          </div>
        ` : ''}
        <div class="vehicle-info">
          <h3 class="vehicle-title">${escapeHtml(title)}</h3>
          <p class="vehicle-derivative">${escapeHtml(vehicle.derivative || '')}</p>
          <div class="vehicle-details">
            <span class="vehicle-price">£${(vehicle.price || 0).toLocaleString()}</span>
            <span class="vehicle-mileage">${(vehicle.mileage || 0).toLocaleString()} mi</span>
            <span class="vehicle-year">${vehicle.year_of_manufacture || ''}</span>
          </div>
          <div class="vehicle-tags">
            ${vehicle.fuel_type ? `<span class="tag fuel">${escapeHtml(vehicle.fuel_type)}</span>` : ''}
            ${vehicle.transmission ? `<span class="tag transmission">${escapeHtml(vehicle.transmission)}</span>` : ''}
            ${vehicle.colour ? `<span class="tag colour">${escapeHtml(vehicle.colour)}</span>` : ''}
          </div>
          <div class="vehicle-actions">
            ${vehicle.cognition_url ? `
              <a href="${escapeHtml(vehicle.cognition_url)}" class="btn btn-small btn-primary" target="_blank">View in Cognition</a>
            ` : ''}
          </div>
        </div>
      </div>
    `;
  }
  
  html += '</div>';
  
  if (vehicles.length > 20) {
    html += `<p class="more-results">Showing first 20 of ${vehicles.length} results</p>`;
  }
  
  return html;
}

// Escape HTML
function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Add spinning animation for sync button
const style = document.createElement('style');
style.textContent = `
  @keyframes spin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
  .spinning {
    animation: spin 1s linear infinite;
  }
`;
document.head.appendChild(style);

// ============================================
// INSIGHTS HANDLING
// ============================================

let pendingInsights = [];
let currentInsightIndex = 0;

// Load pending insights on page load
async function loadPendingInsights() {
  try {
    const response = await fetch('/api/insights/pending');
    const data = await response.json();
    
    if (data.success && data.insights && data.insights.length > 0) {
      pendingInsights = data.insights;
      currentInsightIndex = 0;
      displayCurrentInsight();
      document.getElementById('insightsBanner').style.display = 'block';
    } else {
      document.getElementById('insightsBanner').style.display = 'none';
    }
  } catch (error) {
    console.error('Failed to load insights:', error);
  }
}

function displayCurrentInsight() {
  if (pendingInsights.length === 0) {
    document.getElementById('insightsBanner').style.display = 'none';
    return;
  }
  
  const insight = pendingInsights[currentInsightIndex];
  
  document.getElementById('insightHeadline').textContent = insight.headline;
  document.getElementById('insightDetail').textContent = insight.detail || '';
  document.getElementById('insightVehicle').textContent = 
    `${insight.manufacturer || ''} ${insight.model || ''} (Stock: ${insight.stock_id})`;
  
  // Update counter and nav buttons
  document.getElementById('insightCounter').textContent = 
    `${currentInsightIndex + 1} of ${pendingInsights.length}`;
  document.getElementById('prevInsightBtn').disabled = currentInsightIndex === 0;
  document.getElementById('nextInsightBtn').disabled = currentInsightIndex >= pendingInsights.length - 1;
  
  // Hide nav if only one insight
  document.getElementById('insightNav').style.display = 
    pendingInsights.length > 1 ? 'flex' : 'none';
}

function nextInsight() {
  if (currentInsightIndex < pendingInsights.length - 1) {
    currentInsightIndex++;
    displayCurrentInsight();
  }
}

function prevInsight() {
  if (currentInsightIndex > 0) {
    currentInsightIndex--;
    displayCurrentInsight();
  }
}

async function actionInsight() {
  const insight = pendingInsights[currentInsightIndex];
  if (!insight) return;
  
  try {
    await fetch(`/api/insights/${insight.id}/action`, { method: 'POST' });
    
    // Remove from array and show next
    pendingInsights.splice(currentInsightIndex, 1);
    if (currentInsightIndex >= pendingInsights.length) {
      currentInsightIndex = Math.max(0, pendingInsights.length - 1);
    }
    displayCurrentInsight();
  } catch (error) {
    console.error('Failed to action insight:', error);
  }
}

async function ignoreInsight() {
  const insight = pendingInsights[currentInsightIndex];
  if (!insight) return;
  
  // Simple prompt for reason
  const reason = prompt('Why are you ignoring this insight? (optional)');
  
  try {
    await fetch(`/api/insights/${insight.id}/ignore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: reason || null })
    });
    
    // Remove from array and show next
    pendingInsights.splice(currentInsightIndex, 1);
    if (currentInsightIndex >= pendingInsights.length) {
      currentInsightIndex = Math.max(0, pendingInsights.length - 1);
    }
    displayCurrentInsight();
  } catch (error) {
    console.error('Failed to ignore insight:', error);
  }
}

// Load insights when page loads
document.addEventListener('DOMContentLoaded', () => {
  loadPendingInsights();
});
