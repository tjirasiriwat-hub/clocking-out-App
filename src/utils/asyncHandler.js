/**
 * Wraps an async Express handler or middleware so a rejected promise is
 * forwarded to the error handler.
 *
 * Express 4 does not await handlers: without this, a rejection inside an
 * async handler becomes an unhandled rejection and the request hangs until
 * it times out, instead of returning a clean error response.
 */
function asyncHandler(fn) {
  return function wrapped(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

module.exports = { asyncHandler };
