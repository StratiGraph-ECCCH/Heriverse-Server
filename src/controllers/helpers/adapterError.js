const handleAdapterError = (res, error, options = {}) => {
  const {
    notFoundStatus = 404,
    notFoundMessage = "NOT_FOUND",
    conflictStatus = 409,
    conflictMessage = "CONFLICT",
    defaultStatus = 500,
    defaultMessage = "ERROR",
  } = options;

  if (error && error.status === 404) {
    res.status(notFoundStatus).send(notFoundMessage);
    return;
  }

  if (error && error.status === 409) {
    res.status(conflictStatus).send(conflictMessage);
    return;
  }

  console.error("Adapter error:", error);
  res.status(defaultStatus).send(defaultMessage);
};

module.exports = {
  handleAdapterError,
};
