/** Deliberately not configurable through env, profile metadata or any API. */
export const SUPER_ADMIN = Object.freeze({
  userId: "71ac9c71-1e2a-4f03-8793-c05a3510ae8d",
  email: "vominhnhut31102002@gmail.com",
  googleSubject: "111458946121930963915",
});
export function matchesSuperAdmin(identity: {
  id: string;
  email: string;
  provider_id: string;
  verified: boolean;
}) {
  return (
    identity.id === SUPER_ADMIN.userId &&
    identity.email.toLowerCase() === SUPER_ADMIN.email &&
    identity.provider_id === SUPER_ADMIN.googleSubject &&
    identity.verified === true
  );
}
