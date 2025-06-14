const { getDB } = require('../db/init');

/**
 * Middleware to enforce that only the creator of a resource can modify/delete it.
 * @param {string} tableName - The SQLite table to check
 */
const authorizeCreator = (tableName) => (req, res, next) => {
  try {
    const resourceId = req.params.id;
    const userId = req.user.id;

    if (!resourceId) return res.status(400).json({ error: 'Resource ID required' });

    const db = getDB();
    // Assuming tables track 'created_by'. For settlements, it might be 'paid_by' if created_by is absent.
    // In our schema, expenses have 'created_by'. Settlements do not have created_by, so we use paid_by.
    const query = tableName === 'settlements' 
      ? `SELECT paid_by AS owner FROM ${tableName} WHERE id = ?`
      : `SELECT created_by AS owner FROM ${tableName} WHERE id = ?`;

    const resource = db.prepare(query).get(resourceId);

    if (!resource) {
      return res.status(404).json({ error: `${tableName} not found` });
    }

    if (resource.owner !== userId) {
      return res.status(403).json({ 
        error: 'Forbidden: You do not have permission to modify this resource' 
      });
    }

    next();
  } catch (error) {
    next(error);
  }
};

module.exports = { authorizeCreator };
