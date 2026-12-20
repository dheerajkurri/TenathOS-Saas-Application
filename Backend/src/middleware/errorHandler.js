export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  if (error?.code === 11000) {
    return res.status(409).json({ message: "An account with this email already exists." });
  }

  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return res.status(400).json({ message: "Invalid request data." });
  }

  if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
    return res.status(400).json({ message: "Request body must contain valid JSON." });
  }

  console.error(
    JSON.stringify({
      level: "error",
      requestId: req.requestId,
      message: error.message,
      stack: error.stack,
    })
  );
  return res.status(500).json({
    message: "An unexpected server error occurred.",
    requestId: req.requestId,
  });
}
