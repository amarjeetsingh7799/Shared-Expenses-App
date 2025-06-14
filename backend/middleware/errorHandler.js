const errorHandler = (err, req, res, next) => {
  console.error('🔥 [Global Error Boundary]:', err.message);
  
  // Distinguish between Operational Errors and Programmer Errors
  if (err.isOperational) {
    return res.status(err.statusCode || 400).json({
      error: err.message,
      status: 'error'
    });
  }

  // Programmer Error or unknown crash: Sanitize output for production
  // DO NOT LEAK STACK TRACES OR RAW DB STRINGS
  res.status(500).json({
    error: 'Internal Server Error. Please contact support.',
    status: 'error',
    reference: req.headers['x-request-id'] || 'unknown'
  });
};

class AppError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = { errorHandler, AppError };
