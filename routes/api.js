'use strict';
const crypto = require('crypto');

// In-memory storage for stock likes (in production, use a database)
const stockLikes = new Map();
const ipLikes = new Map();

// Function to anonymize IP address for privacy compliance
function anonymizeIP(ip) {
  // Hash the IP address to anonymize it
  return crypto.createHash('sha256').update(ip).digest('hex').substring(0, 16);
}

// Function to fetch stock data from the proxy API
async function fetchStockData(symbol) {
  try {
    const response = await fetch(`https://stock-price-checker-proxy.freecodecamp.rocks/v1/stock/${symbol}/quote`);
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const data = await response.json();
    return {
      stock: data.symbol,
      price: data.latestPrice
    };
  } catch (error) {
    console.error(`Error fetching stock data for ${symbol}:`, error);
    throw error;
  }
}

// Function to handle like functionality
function handleLike(symbol, ip) {
  const anonymizedIP = anonymizeIP(ip);
  const ipKey = `${anonymizedIP}_${symbol}`;
  
  // Check if this IP has already liked this stock
  if (ipLikes.has(ipKey)) {
    return false; // Already liked
  }
  
  // Add like to stock
  const currentLikes = stockLikes.get(symbol) || 0;
  stockLikes.set(symbol, currentLikes + 1);
  
  // Mark this IP as having liked this stock
  ipLikes.set(ipKey, true);
  
  return true;
}

// Function to get likes for a stock
function getLikes(symbol) {
  return stockLikes.get(symbol) || 0;
}

// Function to calculate relative likes between two stocks
function getRelativeLikes(stock1, stock2) {
  const likes1 = getLikes(stock1);
  const likes2 = getLikes(stock2);
  return likes1 - likes2;
}

module.exports = function (app) {

  app.route('/api/stock-prices')
    .get(async function (req, res) {
      try {
        const { stock, like } = req.query;
        const clientIP = req.ip || req.connection.remoteAddress || req.socket.remoteAddress || req.connection.socket?.remoteAddress;
        
        // Handle like functionality if requested
        if (like === 'true') {
          if (Array.isArray(stock)) {
            // Multiple stocks
            stock.forEach(symbol => handleLike(symbol, clientIP));
          } else {
            // Single stock
            handleLike(stock, clientIP);
          }
        }
        
        if (Array.isArray(stock)) {
          // Handle multiple stocks
          if (stock.length !== 2) {
            return res.status(400).json({ error: 'Please provide exactly 2 stock symbols' });
          }
          
          const [stock1Data, stock2Data] = await Promise.all([
            fetchStockData(stock[0]),
            fetchStockData(stock[1])
          ]);
          
          const relLikes1 = getRelativeLikes(stock[0], stock[1]);
          const relLikes2 = getRelativeLikes(stock[1], stock[0]);
          
          const stockData = [
            {
              stock: stock1Data.stock,
              price: stock1Data.price,
              rel_likes: relLikes1
            },
            {
              stock: stock2Data.stock,
              price: stock2Data.price,
              rel_likes: relLikes2
            }
          ];
          
          res.json({ stockData });
          
        } else {
          // Handle single stock
          if (!stock) {
            return res.status(400).json({ error: 'Stock symbol is required' });
          }
          
          const stockData = await fetchStockData(stock);
          const likes = getLikes(stock);
          
          res.json({
            stockData: {
              stock: stockData.stock,
              price: stockData.price,
              likes: likes
            }
          });
        }
        
      } catch (error) {
        console.error('API Error:', error);
        res.status(500).json({ error: 'Internal server error' });
      }
    });
    
};
