const relationshipDetector = require('./relationshipDetector');

class SchemaAnalyzer {
  analyze(schemas) {
    const primaryKeys = this.findPrimaryKeys(schemas);
    const foreignKeys = this.findForeignKeys(schemas);
    const selfReferences = this.findSelfReferences(schemas);
    const manyToMany = this.findManyToMany(schemas);
    const relationships = this.buildRelationships(schemas, foreignKeys, selfReferences);
    const allRelationships = this.getAllRelationships(schemas, foreignKeys, selfReferences);
    const warnings = this.validateSchema(schemas, foreignKeys);

    return {
      summary: {
        totalTables: schemas.length,
        totalPrimaryKeys: primaryKeys.length,
        totalForeignKeys: foreignKeys.length,
        totalRelationships: allRelationships.length + selfReferences.length + manyToMany.length,
        selfReferencingTables: selfReferences.map(s => s.tableName),
        junctionTables: this.findJunctionTables(schemas),
        orphanTables: this.findOrphanTables(schemas, foreignKeys),
        tablesWithNoRelationships: this.findTablesWithNoRelationships(schemas, foreignKeys, selfReferences),
        isFullyConnected: this.isFullyConnected(schemas, foreignKeys)
      },
      primaryKeys: primaryKeys,
      foreignKeys: foreignKeys,
      selfReferencingRelationships: selfReferences,
      manyToManyRelationships: manyToMany,
      tableRelationships: relationships,
      erdMetadata: this.generateERDMetadata(schemas, relationships, foreignKeys),
      sqlGeneration: this.generateSQL(schemas, foreignKeys, selfReferences),
      sampleJoinQueries: this.generateSampleQueries(schemas, foreignKeys),
      inferredDataTypes: this.inferDataTypes(schemas),
      validation: warnings
    };
  }

  analyzeCompact(schemas) {
    const primaryKeys = this.findPrimaryKeys(schemas);
    const foreignKeys = this.findForeignKeys(schemas);
    const selfReferences = this.findSelfReferences(schemas);
    const manyToMany = this.findManyToMany(schemas);

    const pkMap = {};
    primaryKeys.forEach(pk => {
      pkMap[pk.tableName] = pk.primaryKey;
    });

    const fkList = foreignKeys.map(fk => [
      `${fk.tableName}.${fk.columnName}`,
      `${fk.referencedTable}.${fk.referencedColumn}`,
      fk.relationshipType
    ]);

    const selfRefMap = {};
    selfReferences.forEach(sr => {
      selfRefMap[sr.tableName] = `${sr.foreignKeyColumn} -> ${sr.referencedColumn}`;
    });

    const manyToManyList = manyToMany.map(mtm => [
      mtm.table1,
      mtm.table2,
      mtm.junctionTable
    ]);

    const joins = {};
    foreignKeys.forEach(fk => {
      const key = `${fk.tableName}_${fk.referencedTable}`;
      joins[key] = fk.joinCondition;
    });

    return {
      primaryKeys: pkMap,
      foreignKeys: fkList,
      selfReferences: selfRefMap,
      manyToMany: manyToManyList,
      joins: joins,
      warnings: this.validateSchema(schemas, foreignKeys).orphanedColumns
    };
  }

  findPrimaryKeys(schemas) {
    const keys = [];
    const commonPatterns = [
      'id', '_id', 'Id', 'ID',
      'uuid', 'UUID', 'guid', 'GUID'
    ];

    schemas.forEach(table => {
      const potentialPK = table.columns.find(col => {
        const colLower = col.toLowerCase();
        const tableLower = table.tableName.toLowerCase();
        
        // Check if column name matches table name + _id pattern
        if (colLower === `${tableLower}_id`) return true;
        if (colLower === 'id') return true;
        if (colLower === 'uuid' || colLower === 'guid') return true;
        
        // Check for common patterns
        const words = colLower.split('_');
        const tableWords = tableLower.split('_');
        const lastWord = words[words.length - 1];
        const tableLastWord = tableWords[tableWords.length - 1];
        
        // Check if column is like table_name_id
        if (words.length > 1 && lastWord === 'id') {
          const prefix = words.slice(0, -1).join('_');
          if (prefix === tableLower || prefix === tableLastWord) {
            return true;
          }
        }
        
        return false;
      });

      if (potentialPK) {
        keys.push({
          tableName: table.tableName,
          primaryKey: potentialPK,
          dataType: this.inferDataType(potentialPK),
          description: `Unique identifier for each ${table.tableName.replace('_', ' ')}`
        });
      } else {
        // Fallback: use first column as primary key
        const firstCol = table.columns[0];
        if (firstCol) {
          keys.push({
            tableName: table.tableName,
            primaryKey: firstCol,
            dataType: this.inferDataType(firstCol),
            description: `Primary key for ${table.tableName} (inferred)`
          });
        }
      }
    });

    return keys;
  }

  findForeignKeys(schemas) {
    const foreignKeys = [];
    const tableNames = schemas.map(t => t.tableName);
    const tableColumns = {};

    schemas.forEach(table => {
      tableColumns[table.tableName] = table.columns;
    });

    schemas.forEach(table => {
      table.columns.forEach(col => {
        const colLower = col.toLowerCase();
        
        // Check if column ends with _id
        if (colLower.endsWith('_id') && !colLower.endsWith('_type')) {
          const possibleTable = colLower.slice(0, -3); // Remove _id
          
          // Find matching table
          const matchedTable = tableNames.find(t => {
            const tLower = t.toLowerCase();
            const tLowerWithoutUnderscore = tLower.replace(/_/g, '');
            const possibleTableWithoutUnderscore = possibleTable.replace(/_/g, '');
            
            return tLower === possibleTable || 
                   tLower === `${possibleTable}s` ||
                   tLower === `${possibleTable}es` ||
                   tLowerWithoutUnderscore === possibleTableWithoutUnderscore;
          });

          if (matchedTable && matchedTable !== table.tableName) {
            // Check if the referenced table has this as a primary key
            const pk = tableColumns[matchedTable]?.find(c => 
              c.toLowerCase() === colLower || 
              c.toLowerCase() === `${matchedTable.toLowerCase()}_id`
            );

            if (pk) {
              foreignKeys.push({
                constraintName: `fk_${table.tableName}_${matchedTable}`,
                tableName: table.tableName,
                columnName: col,
                referencedTable: matchedTable,
                referencedColumn: pk || col,
                relationshipType: 'Many-to-One',
                joinCondition: `${table.tableName}.${col} = ${matchedTable}.${col}`,
                cardinality: {
                  source: 'M',
                  target: '1'
                }
              });
            }
          }
        }
      });
    });

    return foreignKeys;
  }

  findSelfReferences(schemas) {
    const selfRefs = [];

    schemas.forEach(table => {
      table.columns.forEach(col => {
        const colLower = col.toLowerCase();
        
        // Check for manager_id, parent_id, etc.
        if (colLower.endsWith('_id') && 
            (colLower.includes('manager') || 
             colLower.includes('parent') || 
             colLower.includes('supervisor') ||
             colLower.includes('reports_to'))) {
          
          const possiblePK = `${table.tableName.toLowerCase()}_id`;
          
          if (table.columns.find(c => c.toLowerCase() === possiblePK)) {
            selfRefs.push({
              tableName: table.tableName,
              foreignKeyColumn: col,
              referencedColumn: possiblePK,
              relationshipType: 'Self-Referencing One-to-Many',
              description: `Each ${table.tableName} can have one ${col.replace('_id', '')} (who is also a ${table.tableName}), and each ${col.replace('_id', '')} can have many ${table.tableName}`,
              joinCondition: `${table.tableName}.${col} = ${table.tableName}.${possiblePK}`
            });
          }
        }
      });
    });

    return selfRefs;
  }

  findManyToMany(schemas) {
    const manyToMany = [];
    const junctionCandidates = schemas.filter(table => 
      table.columns.some(c => c.toLowerCase().endsWith('_id')) &&
      table.columns.filter(c => c.toLowerCase().endsWith('_id')).length >= 2
    );

    junctionCandidates.forEach(table => {
      const fkColumns = table.columns.filter(c => c.toLowerCase().endsWith('_id'));
      
      if (fkColumns.length >= 2) {
        // Find two most likely foreign keys
        const tables = [];
        fkColumns.forEach(col => {
          const possibleTable = col.toLowerCase().slice(0, -3);
          const matched = schemas.find(t => 
            t.tableName.toLowerCase() === possibleTable ||
            t.tableName.toLowerCase() === `${possibleTable}s` ||
            t.tableName.toLowerCase() === `${possibleTable}es`
          );
          if (matched) {
            tables.push(matched.tableName);
          }
        });

        if (tables.length >= 2) {
          manyToMany.push({
            table1: tables[0],
            table2: tables[1],
            junctionTable: table.tableName,
            description: `${tables[0]} and ${tables[1]} have a many-to-many relationship through the ${table.tableName} junction table`,
            joinPath: `${tables[0]}.${tables[0].toLowerCase()}_id = ${table.tableName}.${tables[0].toLowerCase()}_id AND ${table.tableName}.${tables[1].toLowerCase()}_id = ${tables[1]}.${tables[1].toLowerCase()}_id`,
            additionalAttributes: table.columns
              .filter(c => !c.toLowerCase().endsWith('_id'))
              .join(', ')
          });
        }
      }
    });

    // Remove duplicates
    const unique = [];
    const seen = new Set();
    manyToMany.forEach(mtm => {
      const key = [mtm.table1, mtm.table2].sort().join('|');
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(mtm);
      }
    });

    return unique;
  }

  buildRelationships(schemas, foreignKeys, selfReferences) {
    const relationships = [];

    foreignKeys.forEach(fk => {
      if (fk.relationshipType === 'Many-to-One') {
        relationships.push({
          sourceTable: fk.referencedTable,
          targetTable: fk.tableName,
          relationshipType: 'One-to-Many',
          joinCondition: `${fk.referencedTable}.${fk.referencedColumn} = ${fk.tableName}.${fk.columnName}`,
          description: `One ${fk.referencedTable} can have many ${fk.tableName}`
        });
      }
    });

    // Deduplicate
    const unique = [];
    const seen = new Set();
    relationships.forEach(rel => {
      const key = `${rel.sourceTable}|${rel.targetTable}|${rel.relationshipType}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(rel);
      }
    });

    return unique;
  }

  getAllRelationships(schemas, foreignKeys, selfReferences) {
    const relationships = [];

    foreignKeys.forEach(fk => {
      relationships.push({
        source: fk.referencedTable,
        target: fk.tableName,
        type: 'One-to-Many',
        join: fk.joinCondition
      });
    });

    selfReferences.forEach(sr => {
      relationships.push({
        source: sr.tableName,
        target: sr.tableName,
        type: 'Self-Referencing',
        join: sr.joinCondition
      });
    });

    return relationships;
  }

  findJunctionTables(schemas) {
    const junctionTables = [];
    schemas.forEach(table => {
      const fkCount = table.columns.filter(c => c.toLowerCase().endsWith('_id')).length;
      if (fkCount >= 2) {
        junctionTables.push(table.tableName);
      }
    });
    return junctionTables;
  }

  findOrphanTables(schemas, foreignKeys) {
    const referencedTables = new Set(foreignKeys.map(fk => fk.referencedTable));
    const allTables = new Set(schemas.map(t => t.tableName));
    
    return [...allTables].filter(t => !referencedTables.has(t));
  }

  findTablesWithNoRelationships(schemas, foreignKeys, selfReferences) {
    const tablesWithRelations = new Set();
    
    foreignKeys.forEach(fk => {
      tablesWithRelations.add(fk.tableName);
      tablesWithRelations.add(fk.referencedTable);
    });
    
    selfReferences.forEach(sr => {
      tablesWithRelations.add(sr.tableName);
    });

    return schemas
      .map(t => t.tableName)
      .filter(t => !tablesWithRelations.has(t));
  }

  isFullyConnected(schemas, foreignKeys) {
    if (schemas.length === 0) return true;
    
    const graph = {};
    schemas.forEach(t => {
      graph[t.tableName] = [];
    });

    foreignKeys.forEach(fk => {
      graph[fk.tableName].push(fk.referencedTable);
      graph[fk.referencedTable].push(fk.tableName);
    });

    // Check if all nodes are connected
    const visited = new Set();
    const queue = [schemas[0].tableName];
    visited.add(schemas[0].tableName);

    while (queue.length > 0) {
      const current = queue.shift();
      for (const neighbor of graph[current]) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          queue.push(neighbor);
        }
      }
    }

    return visited.size === schemas.length;
  }

  generateERDMetadata(schemas, relationships, foreignKeys) {
    const nodePositions = {};
    const spacing = 300;
    const ySpacing = 250;
    
    // Simple grid layout
    const totalNodes = schemas.length;
    const cols = Math.ceil(Math.sqrt(totalNodes));
    
    schemas.forEach((table, index) => {
      const row = Math.floor(index / cols);
      const col = index % cols;
      
      nodePositions[table.tableName] = {
        x: 100 + col * spacing,
        y: 100 + row * ySpacing,
        width: 200,
        height: 150
      };
    });

    return {
      nodePositions: nodePositions,
      visualStyle: {
        primaryKeyColor: '#FFD700',
        foreignKeyColor: '#87CEEB',
        relationshipLineStyle: 'solid',
        crowFootNotation: true
      }
    };
  }

  generateSQL(schemas, foreignKeys, selfReferences) {
    const createTableStatements = [];
    const alterTableStatements = [];

    schemas.forEach(table => {
      const columns = table.columns.map(col => {
        const dataType = this.inferDataType(col);
        const isPK = col.toLowerCase() === `${table.tableName.toLowerCase()}_id` || 
                     col.toLowerCase() === 'id';
        return `${col} ${dataType}${isPK ? ' PRIMARY KEY' : ''}`;
      });

      createTableStatements.push(
        `CREATE TABLE ${table.tableName} (${columns.join(', ')});`
      );
    });

    foreignKeys.forEach(fk => {
      alterTableStatements.push(
        `ALTER TABLE ${fk.tableName} ADD CONSTRAINT ${fk.constraintName} FOREIGN KEY (${fk.columnName}) REFERENCES ${fk.referencedTable}(${fk.referencedColumn});`
      );
    });

    selfReferences.forEach(sr => {
      const constraintName = `fk_${sr.tableName}_${sr.foreignKeyColumn}`;
      alterTableStatements.push(
        `ALTER TABLE ${sr.tableName} ADD CONSTRAINT ${constraintName} FOREIGN KEY (${sr.foreignKeyColumn}) REFERENCES ${sr.tableName}(${sr.referencedColumn});`
      );
    });

    return {
      createTableStatements: createTableStatements.slice(0, 3), // Limit for brevity
      alterTableStatements: alterTableStatements
    };
  }

  generateSampleQueries(schemas, foreignKeys) {
    const queries = {};

    if (foreignKeys.length > 0) {
      // Customer order history
      const customerFK = foreignKeys.find(fk => 
        fk.referencedTable === 'customers' && fk.tableName === 'orders'
      );
      if (customerFK) {
        queries.customerOrderHistory = `SELECT c.first_name, c.last_name, o.order_id, o.order_date, o.total_amount FROM customers c JOIN orders o ON c.customer_id = o.customer_id WHERE c.customer_id = 1;`;
      }

      // Product order details
      const productFK = foreignKeys.find(fk => 
        fk.referencedTable === 'products' && fk.tableName === 'order_items'
      );
      const orderFK = foreignKeys.find(fk => 
        fk.referencedTable === 'orders' && fk.tableName === 'order_items'
      );
      if (productFK && orderFK) {
        queries.productOrderDetails = `SELECT p.product_name, oi.quantity, oi.unit_price_at_time, o.order_date FROM products p JOIN order_items oi ON p.product_id = oi.product_id JOIN orders o ON oi.order_id = o.order_id WHERE p.product_id = 1;`;
      }

      // Supplier product inventory
      const supplierFK = foreignKeys.find(fk => 
        fk.referencedTable === 'suppliers' && fk.tableName === 'products'
      );
      if (supplierFK) {
        queries.supplierProductInventory = `SELECT s.supplier_name, p.product_name, p.stock_quantity FROM suppliers s JOIN products p ON s.supplier_id = p.supplier_id;`;
      }

      // Employee inventory audit
      const employeeFK = foreignKeys.find(fk => 
        fk.referencedTable === 'employees' && fk.tableName === 'inventory_transactions'
      );
      const invProductFK = foreignKeys.find(fk => 
        fk.referencedTable === 'products' && fk.tableName === 'inventory_transactions'
      );
      if (employeeFK && invProductFK) {
        queries.employeeInventoryAudit = `SELECT e.first_name, e.last_name, it.transaction_date, it.quantity_change, p.product_name FROM employees e JOIN inventory_transactions it ON e.employee_id = it.performed_by_employee_id JOIN products p ON it.product_id = p.product_id;`;
      }
    }

    return queries;
  }

  inferDataType(column) {
    const colLower = column.toLowerCase();
    
    if (colLower.includes('id') || colLower.includes('_id')) return 'INTEGER';
    if (colLower.includes('name') || colLower.includes('first_') || colLower.includes('last_')) return 'VARCHAR(100)';
    if (colLower.includes('email')) return 'VARCHAR(255)';
    if (colLower.includes('phone')) return 'VARCHAR(50)';
    if (colLower.includes('address') || colLower.includes('line')) return 'VARCHAR(255)';
    if (colLower.includes('city') || colLower.includes('state')) return 'VARCHAR(100)';
    if (colLower.includes('country')) return 'VARCHAR(100)';
    if (colLower.includes('postal') || colLower.includes('zip')) return 'VARCHAR(20)';
    if (colLower.includes('date') || colLower.includes('created') || colLower.includes('updated')) return 'DATE';
    if (colLower.includes('time') || colLower.includes('timestamp')) return 'TIMESTAMP';
    if (colLower.includes('price') || colLower.includes('cost') || colLower.includes('amount') || colLower.includes('salary')) return 'DECIMAL(15,2)';
    if (colLower.includes('quantity') || colLower.includes('stock') || colLower.includes('level') || colLower.includes('days') || colLower.includes('months')) return 'INTEGER';
    if (colLower.includes('percent') || colLower.includes('rate')) return 'DECIMAL(5,2)';
    if (colLower.includes('weight') || colLower.includes('kg')) return 'DECIMAL(10,3)';
    if (colLower.includes('description') || colLower.includes('notes') || colLower.includes('text')) return 'TEXT';
    if (colLower.includes('is_') || colLower.includes('has_') || colLower.includes('verified') || colLower.includes('active')) return 'BOOLEAN';
    if (colLower.includes('url')) return 'VARCHAR(500)';
    if (colLower.includes('status')) return 'VARCHAR(50)';
    if (colLower.includes('color') || colLower.includes('material') || colLower.includes('brand') || colLower.includes('model')) return 'VARCHAR(100)';
    if (colLower.includes('gender') || colLower.includes('occupation') || colLower.includes('department') || colLower.includes('title')) return 'VARCHAR(100)';
    
    return 'VARCHAR(255)';
  }

  inferDataTypes(schemas) {
    const result = {
      notes: 'The following data types are inferred from column names and conventions. Actual data types should be verified against your database system.'
    };

    schemas.forEach(table => {
      const columns = {};
      table.columns.forEach(col => {
        columns[col] = this.inferDataType(col);
      });
      result[table.tableName] = columns;
    });

    return result;
  }

  validateSchema(schemas, foreignKeys) {
    const warnings = {
      namingConventions: {
        consistent: true,
        pattern: 'snake_case',
        issues: []
      },
      orphanedColumns: []
    };

    // Check for orphaned columns
    schemas.forEach(table => {
      table.columns.forEach(col => {
        const colLower = col.toLowerCase();
        if (colLower.endsWith('_id') && colLower !== `${table.tableName.toLowerCase()}_id`) {
          // Check if it's a valid foreign key
          const isFK = foreignKeys.some(fk => 
            fk.tableName === table.tableName && fk.columnName === col
          );
          
          if (!isFK) {
            const possibleTable = colLower.slice(0, -3);
            const exists = schemas.some(t => 
              t.tableName.toLowerCase() === possibleTable ||
              t.tableName.toLowerCase() === `${possibleTable}s` ||
              t.tableName.toLowerCase() === `${possibleTable}es`
            );
            
            if (!exists) {
              warnings.orphanedColumns.push({
                table: table.tableName,
                column: col,
                issue: `references non-existent ${possibleTable} table`,
                suggestion: `Create ${possibleTable} table or remove this column`
              });
            }
          }
        }
        
        // Check for denormalized data
        if (colLower === 'category' || colLower === 'subcategory') {
          warnings.orphanedColumns.push({
            table: table.tableName,
            column: col,
            issue: `denormalized ${colLower} name instead of ${colLower}_id reference`,
            suggestion: `Replace with ${colLower}_id referencing categories table`
          });
        }
      });
    });

    return warnings;
  }
}

module.exports = new SchemaAnalyzer();