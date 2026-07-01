const { GoogleGenerativeAI } = require('@google/generative-ai');

class GeminiService {
  constructor() {
    const apiKey = "AIzaSyA_cHZHv073wHNZfgCp4So01TCyKudm6V4";
    
    if (!apiKey) {
      console.warn('⚠️  GEMINI_API_KEY not found in environment variables');
      this.initialized = false;
      return;
    }
    
    try {
      this.genAI = new GoogleGenerativeAI(apiKey);
      
      // ✅ FIXED: Use correct variable name
      const modelNames = [
        "gemini-1.5-flash",
        "gemini-1.5-pro",
        "gemini-1.0-pro"
      ];
      
      this.modelNames = modelNames;
      this.currentModelIndex = 0;
      
      // Initialize with first model
      this.model = this.genAI.getGenerativeModel({ 
        model: 'gemini-1.5-flash',
        generationConfig: {
          temperature: 0.1,
          topK: 1,
          topP: 0.8,
          maxOutputTokens: 8192,
        }
      });
      this.modelName = 'gemini-1.5-flash';
      this.initialized = true;
      
      console.log('✅ Gemini AI service initialized successfully');
      console.log(`📦 Using model: ${this.modelName}`);
    } catch (error) {
      console.error('❌ Failed to initialize Gemini:', error.message);
      this.initialized = false;
    }
  }

  // Main analysis method
  async validateAndCorrectSchema(schemas) {
    console.log('🔍 Gemini: Starting schema validation...');
    
    if (!this.initialized) {
      throw new Error('Gemini API not initialized. Please check your API key.');
    }

    const prompt = this.buildPrompt(schemas);
    
    try {
      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();
      
      console.log('✅ Gemini: Response received');
      
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        console.error('❌ No valid JSON found in response:', text.substring(0, 200));
        throw new Error('No valid JSON found in AI response');
      }
      
      try {
        const parsedResponse = JSON.parse(jsonMatch[0]);
        return parsedResponse;
      } catch (parseError) {
        console.error('❌ Failed to parse JSON:', parseError.message);
        throw new Error('Invalid JSON response from AI');
      }
    } catch (error) {
      console.error('❌ Gemini API Error:', error.message);
      
      if (error.status === 404) {
        return this.tryNextModel(schemas);
      }
      
      throw new Error(`AI analysis failed: ${error.message}`);
    }
  }

  // Cross-check method
  async crossCheck(schemas) {
    console.log('🔍 Gemini: Starting cross-check...');
    
    if (!this.initialized) {
      throw new Error('Gemini API not initialized. Please check your API key.');
    }

    const prompt = this.buildCrossCheckPrompt(schemas);
    
    try {
      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();
      
      console.log('✅ Gemini: Cross-check response received');
      
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        console.error('❌ No valid JSON found in response:', text.substring(0, 200));
        throw new Error('No valid JSON found in AI response');
      }
      
      try {
        const parsedResponse = JSON.parse(jsonMatch[0]);
        return parsedResponse;
      } catch (parseError) {
        console.error('❌ Failed to parse JSON:', parseError.message);
        throw new Error('Invalid JSON response from AI');
      }
    } catch (error) {
      console.error('❌ Gemini Cross-check Error:', error.message);
      
      if (error.status === 404) {
        return this.tryNextModelForCrossCheck(schemas);
      }
      
      throw new Error(`AI cross-check failed: ${error.message}`);
    }
  }

  async tryNextModel(schemas) {
    console.log('🔄 Trying next Gemini model...');
    const prompt = this.buildPrompt(schemas);
    
    for (let i = 0; i < this.modelNames.length; i++) {
      try {
        const modelName = this.modelNames[i];
        console.log(`🔄 Testing model: ${modelName}`);
        
        const model = this.genAI.getGenerativeModel({ 
          model: modelName,
          generationConfig: {
            temperature: 0.1,
            topK: 1,
            topP: 0.8,
            maxOutputTokens: 8192,
          }
        });
        
        const result = await model.generateContent(prompt);
        const response = await result.response;
        const text = response.text();
        
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          this.model = model;
          this.modelName = modelName;
          console.log(`✅ Successfully using model: ${modelName}`);
          return JSON.parse(jsonMatch[0]);
        }
      } catch (error) {
        console.warn(`❌ Model ${this.modelNames[i]} failed:`, error.message);
        continue;
      }
    }
    
    throw new Error('All Gemini models failed');
  }

  async tryNextModelForCrossCheck(schemas) {
    console.log('🔄 Trying next Gemini model for cross-check...');
    const prompt = this.buildCrossCheckPrompt(schemas);
    
    for (let i = 0; i < this.modelNames.length; i++) {
      try {
        const modelName = this.modelNames[i];
        console.log(`🔄 Testing model for cross-check: ${modelName}`);
        
        const model = this.genAI.getGenerativeModel({ 
          model: modelName,
          generationConfig: {
            temperature: 0.1,
            topK: 1,
            topP: 0.8,
            maxOutputTokens: 8192,
          }
        });
        
        const result = await model.generateContent(prompt);
        const response = await result.response;
        const text = response.text();
        
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          this.model = model;
          this.modelName = modelName;
          console.log(`✅ Successfully using model for cross-check: ${modelName}`);
          return JSON.parse(jsonMatch[0]);
        }
      } catch (error) {
        console.warn(`❌ Model ${this.modelNames[i]} failed for cross-check:`, error.message);
        continue;
      }
    }
    
    throw new Error('All Gemini models failed for cross-check');
  }

  buildPrompt(schemas) {
    return `
You are a database schema expert. Analyze the following JSON array containing table schemas (table names and columns only).

INPUT SCHEMAS:
${JSON.stringify(schemas, null, 2)}

TASK:
1. Validate the schema for correctness
2. Identify ALL relationships between tables (including self-referencing)
3. Identify primary keys and foreign keys
4. Suggest corrections for any issues found

Return a JSON response with the following structure:

{
  "status": "valid" | "needs_correction",
  "summary": {
    "totalTables": 0,
    "totalPrimaryKeys": 0,
    "totalForeignKeys": 0,
    "totalRelationships": 0,
    "selfReferencingTables": [],
    "junctionTables": [],
    "isFullyConnected": true,
    "overallAssessment": "Brief summary of schema quality"
  },
  "issues": [
    {
      "severity": "error" | "warning" | "info",
      "table": "table_name",
      "column": "column_name",
      "issue": "Description of the issue",
      "suggestion": "How to fix it"
    }
  ],
  "corrections": {
    "addForeignKeys": [
      {
        "table": "table_name",
        "column": "column_name",
        "references": {
          "table": "referenced_table",
          "column": "referenced_column"
        }
      }
    ],
    "removeColumns": [],
    "renameColumns": [],
    "addTables": []
  },
  "correctedSchema": [],
  "relationships": [],
  "primaryKeys": [],
  "foreignKeys": [],
  "recommendations": []
}

Return ONLY valid JSON, no markdown or other text.`;
  }

  buildCrossCheckPrompt(schemas) {
    return `
You are a database schema expert. Cross-check and validate the following JSON array containing table schemas.

INPUT SCHEMAS:
${JSON.stringify(schemas, null, 2)}

TASK:
1. Validate the schema for correctness
2. Identify ALL relationships between tables (including self-referencing)
3. Identify primary keys and foreign keys
4. Flag any issues, inconsistencies, or missing elements
5. DO NOT generate corrections - only validate and report

Return a JSON response with the following structure:

{
  "status": "valid" | "needs_correction",
  "validationSummary": {
    "isValid": true,
    "totalTables": 0,
    "totalPrimaryKeys": 0,
    "totalForeignKeys": 0,
    "totalRelationships": 0,
    "selfReferencingTables": [],
    "junctionTables": [],
    "isFullyConnected": true,
    "overallAssessment": "Brief summary"
  },
  "issues": [],
  "relationships": [],
  "primaryKeys": [],
  "foreignKeys": [],
  "missingRelationships": [],
  "denormalizedColumns": [],
  "recommendations": [],
  "schemaQuality": {
    "score": "A",
    "normalization": "3NF",
    "completeness": "high",
    "consistency": "high"
  }
}

Return ONLY valid JSON, no markdown or other text.`;
  }

  // Helper method to test API key
  async testConnection() {
    try {
      if (!this.initialized) {
        return { success: false, message: 'Not initialized' };
      }
      
      const testPrompt = 'Return {"test": "success"}';
      const result = await this.model.generateContent(testPrompt);
      const response = await result.response;
      
      return { 
        success: true, 
        message: 'Connection successful',
        model: this.modelName
      };
    } catch (error) {
      return { 
        success: false, 
        message: error.message 
      };
    }
  }
}

// Export as singleton
module.exports = new GeminiService();