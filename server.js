require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const analyzeRoutes = require('./routes/analyze');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(helmet());
app.use(cors());
app.use(morgan('dev'));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Routes
app.use('/api/analyze', analyzeRoutes);

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    timestamp: new Date().toISOString(),
    message: 'Schema Analyzer API is running',
    aiService: {
      gemini: process.env.GEMINI_API_KEY ? 'Configured ✅' : 'Not configured ⚠️'
    }
  });
});

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    name: 'Schema Analyzer API',
    version: '2.0.0',
    endpoints: {
      'POST /api/analyze': 'Rule-based schema analysis',
      'POST /api/analyze/compact': 'Compact rule-based analysis',
      'POST /api/analyze/ai': 'AI-powered schema analysis with corrections',
      'GET /api/analyze/ai/health': 'Check AI service status',
      'GET /health': 'API health check'
    }
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    status: 'error',
    message: `Route ${req.method} ${req.url} not found`,
    availableEndpoints: [
      'POST /api/analyze',
      'POST /api/analyze/compact',
      'POST /api/analyze/ai',
      'GET /api/analyze/ai/health',
      'GET /health'
    ]
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Error:', err);
  res.status(err.status || 500).json({
    status: 'error',
    message: err.message || 'Internal server error',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Schema Analyzer API running on port ${PORT}`);
  console.log(`📝 Endpoints:`);
  console.log(`   POST http://localhost:${PORT}/api/analyze`);
  console.log(`   POST http://localhost:${PORT}/api/analyze/ai (AI-powered)`);
  console.log(`   GET  http://localhost:${PORT}/api/analyze/ai/health`);
  console.log(`\n🤖 AI Service: ${process.env.GEMINI_API_KEY ? 'Configured ✅' : 'Not configured ⚠️'}`);
});