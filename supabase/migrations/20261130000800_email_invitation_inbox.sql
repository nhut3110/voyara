CREATE TABLE private.email_invite_decisions (
  invitation_id uuid NOT NULL REFERENCES public.space_invitations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  declined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(invitation_id,user_id)
);
REVOKE ALL ON private.email_invite_decisions FROM PUBLIC,anon,authenticated;
CREATE INDEX space_invitations_target_email ON public.space_invitations(target_email,expires_at)
WHERE target_email IS NOT NULL AND revoked_at IS NULL AND consumed_at IS NULL;
