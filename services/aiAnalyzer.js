const geminiService = require('./geminiService');
const schemaAnalyzer = require('./schemaAnalyzer');

class AIAnalyzer {
  async analyze(schemas) {
    try {
      if (!Array.isArray(schemas) || schemas.length === 0) {
        throw new Error('Invalid input: expected non-empty array of table schemas');
      }

      console.log('🤖 Starting AI analysis...');
      const result = await geminiService.validateAndCorrectSchema(schemas);
      
      result.timestamp = new Date().toISOString();
      result.analyzer = 'Gemini AI v1.0';
      
      console.log('✅ AI analysis completed');
      return result;
    } catch (error) {
      console.error('❌ AI Analysis Error:', error.message);
      throw error;
    }
  }

  async crossCheck(schemas) {
    try {
      if (!Array.isArray(schemas) || schemas.length === 0) {
        throw new Error('Invalid input: expected non-empty array of table schemas');
      }

      console.log('🤖 Starting AI cross-check...');
      const result = await geminiService.crossCheck(schemas);
      
      result.timestamp = new Date().toISOString();
      result.analyzer = 'Gemini AI v1.0 (Cross-Check)';
      
      console.log('✅ AI cross-check completed');
      return result;
    } catch (error) {
      console.error('❌ AI Cross-Check Error:', error.message);
      throw error;
    }
  }

  fallbackAnalysis(schemas) {
    console.log('⚠️ Using fallback analysis (rule-based)');
    const analysis = schemaAnalyzer.analyze(schemas);
    
    return {
      status: 'needs_correction',
      summary: analysis.summary,
      issues: this.generateIssuesFromAnalysis(schemas, analysis),
      corrections: {
        addForeignKeys: this.suggestForeignKeys(schemas, analysis),
        removeColumns: [],
        renameColumns: [],
        addTables: []
      },
      correctedSchema: schemas,
      relationships: analysis.tableRelationships,
      primaryKeys: analysis.primaryKeys,
      foreignKeys: analysis.foreignKeys,
      recommendations: [
        'Consider normalizing data by replacing denormalized columns with foreign keys',
        'Add primary keys to all tables',
        'Review relationship definitions'
      ],
      timestamp: new Date().toISOString(),
      analyzer: 'Rule-based Fallback',
      _note: 'AI analysis failed, using rule-based analysis'
    };
  }

  fallbackCrossCheck(schemas) {
    console.log('⚠️ Using fallback cross-check (rule-based)');
    const analysis = schemaAnalyzer.analyze(schemas);
    
    const issues = [];
    const missingRelationships = [];
    const denormalizedColumns = [];

    schemas.forEach(table => {
      table.columns.forEach(col => {
        if (col === 'category' || col === 'subcategory') {
          denormalizedColumns.push({
            table: table.tableName,
            column: col,
            suggestion: `Replace with ${col}_id referencing appropriate table`
          });
        }
      });

      const hasRelations = analysis.foreignKeys.some(fk => 
        fk.tableName === table.tableName || fk.referencedTable === table.tableName
      );
      
      if (!hasRelations) {
        issues.push({
          severity: 'info',
          table: table.tableName,
          column: null,
          issue: 'Table has no relationships',
          suggestion: 'Consider if this table should be connected to others'
        });
      }
    });

    schemas.forEach(table => {
      table.columns.forEach(col => {
        const colLower = col.toLowerCase();
        if (colLower.endsWith('_id') && colLower !== `${table.tableName.toLowerCase()}_id`) {
          const isFK = analysis.foreignKeys.some(fk => 
            fk.tableName === table.tableName && fk.columnName === col
          );
          
          if (!isFK) {
            const possibleTable = colLower.slice(0, -3);
            missingRelationships.push({
              fromTable: table.tableName,
              fromColumn: col,
              toTable: possibleTable,
              toColumn: `${possibleTable}_id`,
              reason: `Column ${col} suggests a relationship with ${possibleTable} table`
            });
          }
        }
      });
    });

    const totalTables = schemas.length;
    const tablesWithRelations = new Set();
    analysis.foreignKeys.forEach(fk => {
      tablesWithRelations.add(fk.tableName);
      tablesWithRelations.add(fk.referencedTable);
    });
    const connectivityRatio = tablesWithRelations.size / totalTables;

    let qualityScore = 'B';
    let normalization = '2NF';
    
    if (connectivityRatio < 0.3) {
      qualityScore = 'D';
      normalization = '1NF';
    } else if (connectivityRatio < 0.6) {
      qualityScore = 'C';
      normalization = '2NF';
    } else if (connectivityRatio < 0.8) {
      qualityScore = 'B';
      normalization = '3NF';
    } else {
      qualityScore = 'A';
      normalization = 'BCNF';
    }

    return {
      status: analysis.summary.isFullyConnected ? 'valid' : 'needs_correction',
      validationSummary: {
        isValid: analysis.summary.isFullyConnected,
        totalTables: analysis.summary.totalTables,
        totalPrimaryKeys: analysis.summary.totalPrimaryKeys,
        totalForeignKeys: analysis.summary.totalForeignKeys,
        totalRelationships: analysis.summary.totalRelationships,
        selfReferencingTables: analysis.summary.selfReferencingTables || [],
        junctionTables: analysis.summary.junctionTables || [],
        isFullyConnected: analysis.summary.isFullyConnected,
        overallAssessment: analysis.summary.isFullyConnected ? 
          'Schema is well connected' : 
          'Schema has disconnected tables'
      },
      issues: issues,
      relationships: analysis.tableRelationships || [],
      primaryKeys: analysis.primaryKeys || [],
      foreignKeys: analysis.foreignKeys || [],
      missingRelationships: missingRelationships,
      denormalizedColumns: denormalizedColumns,
      recommendations: [
        'Consider normalizing denormalized columns',
        'Add foreign keys for identified relationships',
        'Review disconnected tables for missing relationships'
      ],
      schemaQuality: {
        score: qualityScore,
        normalization: normalization,
        completeness: connectivityRatio > 0.7 ? 'high' : 'medium',
        consistency: 'medium'
      },
      timestamp: new Date().toISOString(),
      analyzer: 'Rule-based Fallback (Cross-Check)',
      _note: 'AI cross-check failed, using rule-based analysis'
    };
  }

  generateIssuesFromAnalysis(schemas, analysis) {
    const issues = [];

    schemas.forEach(table => {
      table.columns.forEach(col => {
        if (col === 'category' || col === 'subcategory') {
          issues.push({
            severity: 'warning',
            table: table.tableName,
            column: col,
            issue: `Denormalized ${col} column`,
            suggestion: `Replace with ${col}_id referencing categories table`
          });
        }
      });
    });

    const tablesWithRelations = new Set();
    if (analysis.foreignKeys) {
      analysis.foreignKeys.forEach(fk => {
        tablesWithRelations.add(fk.tableName);
        tablesWithRelations.add(fk.referencedTable);
      });
    }

    schemas.forEach(table => {
      if (!tablesWithRelations.has(table.tableName)) {
        issues.push({
          severity: 'info',
          table: table.tableName,
          column: null,
          issue: 'Table has no relationships',
          suggestion: 'Consider if this table should be connected to others'
        });
      }
    });

    return issues;
  }

  suggestForeignKeys(schemas, analysis) {
    const suggestions = [];
    
    schemas.forEach(table => {
      table.columns.forEach(col => {
        const colLower = col.toLowerCase();
        if (colLower.endsWith('_id') && colLower !== `${table.tableName.toLowerCase()}_id`) {
          const isFK = analysis.foreignKeys ? analysis.foreignKeys.some(fk => 
            fk.tableName === table.tableName && fk.columnName === col
          ) : false;
          
          if (!isFK) {
            const possibleTable = colLower.slice(0, -3);
            const exists = schemas.some(t => 
              t.tableName.toLowerCase() === possibleTable ||
              t.tableName.toLowerCase() === `${possibleTable}s` ||
              t.tableName.toLowerCase() === `${possibleTable}es`
            );
            
            if (exists) {
              suggestions.push({
                table: table.tableName,
                column: col,
                references: {
                  table: possibleTable,
                  column: `${possibleTable}_id`
                }
              });
            }
          }
        }
      });
    });

    return suggestions;
  }
}

module.exports = new AIAnalyzer();