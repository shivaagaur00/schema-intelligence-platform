const express = require('express');
const router = express.Router();
const analyzeController = require('../controllers/analyzeController');

// Regular analysis (rule-based)
router.post('/', analyzeController.analyzeSchema);
router.post('/compact', analyzeController.analyzeSchemaCompact);

// AI-powered endpoints
router.post('/ai', analyzeController.analyzeWithAI);
router.post('/ai/cross-check', analyzeController.crossCheckWithAI);  // NEW
router.get('/ai/health', analyzeController.checkAIService);

// Sample data endpoint
router.get('/sample', (req, res) => {
  const sampleData = [
    {
      tableName: "customers",
      columns: ["customer_id", "first_name", "last_name", "email"]
    },
    {
      tableName: "orders",
      columns: ["order_id", "order_date", "customer_id"]
    }
  ];
  
  res.json({
    message: "Sample data for testing",
    sample: sampleData,
    usage: {
      method: "POST",
      url: "/api/analyze/ai/cross-check",
      body: sampleData
    }
  });
});

module.exports = router;