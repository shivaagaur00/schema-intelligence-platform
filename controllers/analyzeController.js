const schemaAnalyzer = require('../services/schemaAnalyzer');
const aiAnalyzer = require('../services/aiAnalyzer');
const geminiService = require('../services/geminiService');

exports.analyzeSchema = (req, res, next) => {
  try {
    const schemas = req.body;
    
    if (!Array.isArray(schemas) || schemas.length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Request body must be a non-empty array of table schemas'
      });
    }

    const analysis = schemaAnalyzer.analyze(schemas);

    res.status(200).json({
      status: 'success',
      message: 'Schema analysis completed successfully',
      analysis: analysis
    });
  } catch (error) {
    next(error);
  }
};

exports.analyzeSchemaCompact = (req, res, next) => {
  try {
    const schemas = req.body;
    
    if (!Array.isArray(schemas) || schemas.length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Request body must be a non-empty array of table schemas'
      });
    }

    const analysis = schemaAnalyzer.analyzeCompact(schemas);

    res.status(200).json({
      success: true,
      ...analysis
    });
  } catch (error) {
    next(error);
  }
};

exports.analyzeWithAI = async (req, res, next) => {
  try {
    const schemas = req.body;
    
    if (!Array.isArray(schemas) || schemas.length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Request body must be a non-empty array of table schemas'
      });
    }

    for (const table of schemas) {
      if (!table.tableName || !Array.isArray(table.columns)) {
        return res.status(400).json({
          status: 'error',
          message: 'Each schema must have tableName and columns array'
        });
      }
    }

    let result;
    try {
      result = await aiAnalyzer.analyze(schemas);
    } catch (aiError) {
      console.warn('AI analysis failed, using fallback:', aiError.message);
      result = aiAnalyzer.fallbackAnalysis(schemas);
      result.usingFallback = true;
      result.fallbackReason = aiError.message;
    }

    res.status(200).json({
      status: 'success',
      message: 'AI schema analysis completed',
      data: result
    });
  } catch (error) {
    console.error('Error in AI analysis:', error);
    next(error);
  }
};

// NEW: Cross-check endpoint
exports.crossCheckWithAI = async (req, res, next) => {
  try {
    const schemas = req.body;
    
    if (!Array.isArray(schemas) || schemas.length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Request body must be a non-empty array of table schemas'
      });
    }

    for (const table of schemas) {
      if (!table.tableName || !Array.isArray(table.columns)) {
        return res.status(400).json({
          status: 'error',
          message: 'Each schema must have tableName and columns array'
        });
      }
    }

    let result;
    try {
      result = await aiAnalyzer.crossCheck(schemas);
    } catch (aiError) {
      console.warn('AI cross-check failed, using fallback:', aiError.message);
      result = aiAnalyzer.fallbackCrossCheck(schemas);
      result.usingFallback = true;
      result.fallbackReason = aiError.message;
    }

    res.status(200).json({
      status: 'success',
      message: 'AI schema cross-check completed',
      data: result
    });
  } catch (error) {
    console.error('Error in AI cross-check:', error);
    next(error);
  }
};

exports.checkAIService = async (req, res) => {
  try {
    const isAvailable = process.env.GEMINI_API_KEY && 
                        process.env.GEMINI_API_KEY.length > 0;
    
    res.status(200).json({
      status: 'success',
      aiService: {
        provider: 'Google Gemini',
        model: 'gemini-pro',
        available: isAvailable,
        initialized: geminiService.initialized || false,
        message: isAvailable ? 'AI service is ready' : 'API key not configured'
      }
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: error.message
    });
  }
};