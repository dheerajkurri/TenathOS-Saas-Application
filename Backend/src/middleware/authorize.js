export function authorizeRoles(...allowedRoles) {
  return function requireRole(req, res, next) {
    if (!allowedRoles.includes(req.user.role)) {
      return res
        .status(403)
        .json({ message: "You do not have permission to perform this action." });
    }

    return next();
  };
}

export function authorizeOrganization(parameterName = "organizationId") {
  return function requireOrganization(req, res, next) {
    const requestedOrganizationId = req.params[parameterName];

    if (!/^[a-f\d]{24}$/i.test(requestedOrganizationId)) {
      return res.status(400).json({ message: "Invalid organization ID." });
    }

    if (
      requestedOrganizationId.toLowerCase() !==
      req.user.organizationId.toString().toLowerCase()
    ) {
      return res.status(403).json({ message: "You do not have access to this organization." });
    }

    return next();
  };
}
