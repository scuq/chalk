-- chalk -- migration 0069 (161-1: account deletion)
--
-- A user delete failed while a proposal row still named the user, because
-- proposals.created_by, proposal_votes.voter_id, and
-- proposal_eligibility.voter_id referenced users(id) with NO ACTION (0036).
-- This migration drops the three foreign keys. The rows keep the user id
-- that they hold, the same as messages.deleted_by. A vote that was cast, and
-- the frozen eligibility snapshot of an open proposal, do not change when a
-- voter is deleted. This keeps the frozen denominator rule of 0036 (H1).


ALTER TABLE proposals
  DROP CONSTRAINT IF EXISTS proposals_created_by_fkey;
ALTER TABLE proposal_votes
  DROP CONSTRAINT IF EXISTS proposal_votes_voter_id_fkey;
ALTER TABLE proposal_eligibility
  DROP CONSTRAINT IF EXISTS proposal_eligibility_voter_id_fkey;
