export interface ApplicationSubmissionCheck {
  applicantUid: string;
  requestingUid: string;
  applicantApproved: boolean;
  applicantApprovedAt?: string;
}

/**
 * Enforces explicit human-in-the-loop applicant approval before any job application submission.
 */
export function verifyExplicitApplicantApproval(
  check: ApplicationSubmissionCheck
): { authorized: true } | { authorized: false; reason: string } {
  if (check.applicantUid !== check.requestingUid) {
    return {
      authorized: false,
      reason: 'Only the verified applicant may authorize their own job application.',
    };
  }
  if (!check.applicantApproved || !check.applicantApprovedAt) {
    return {
      authorized: false,
      reason:
        'Application cannot be submitted without explicit applicant review and approval.',
    };
  }
  return { authorized: true };
}
