export function adminPermissions(user = null) {
  if (user?.role !== "admin") return [];
  const raw = process.env.ADMIN_PERMISSIONS || "moderation:read,listing:approve,listing:reject,listing:archive,seller:verify,audit:read,bulk:moderate";
  return raw.split(",").map(item => item.trim()).filter(Boolean);
}

export function hasAdminPermission(user, permission) {
  const permissions = adminPermissions(user);
  return permissions.includes("*") || permissions.includes(permission);
}
