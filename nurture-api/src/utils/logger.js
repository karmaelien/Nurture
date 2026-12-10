const isProduction = process.env.NODE_ENV === 'production';

// Fields that describe what went wrong without the values involved.
const safeError = (err) => ({
  name: err.name,
  code: err.code,
  constraint: err.constraint,
  table: err.table,
  column: err.column,
  stack: err.stack?.split('\n').slice(1).join('\n'),
});

exports.safeError = safeError;

exports.logError = (err, req) => {
  if (!isProduction) {
    console.error(err);
    return;
  }
  console.error(JSON.stringify({
    level: 'error',
    requestId: req?.id,
    method: req?.method,
    route: req?.route ? req.baseUrl + req.route.path : undefined,
    ...safeError(err),
  }));
};