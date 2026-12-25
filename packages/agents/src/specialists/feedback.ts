import { DAY_MS } from '@carecrew/core';
import { POOR_RATING } from '../tools';
import { wording } from '../wording';
import { inMs, type Specialist } from './types';

const COMMENT_VALID_MS = DAY_MS;
/** Shown to the manager in place of a comment that belongs to the doctor. */
export const CLINICAL_COMMENT = 'The comment mentions something medical, so it is in the clinical inbox.';

/** A poor rating goes to the manager at once and never leads to a review request. */
export const feedback: Specialist = {
  id: 'feedback',
  intents: [],
  asks: ['rating', 'feedback_comment'],
  async handle({ pending, answer, tools, language, now }) {
    if (pending?.kind === 'rating' && answer?.kind === 'rating') {
      const { reviewLink } = await tools.use('lookupClinic', {});
      const { feedbackId } = await tools.use('saveRating', { appointmentId: pending.appointmentId, rating: answer.rating, requestReview: reviewLink !== undefined });
      if (answer.rating <= POOR_RATING) {
        return { reply: wording.feedbackSorry[language](), pending: { kind: 'feedback_comment', feedbackId, expiresAt: inMs(now, COMMENT_VALID_MS) } };
      }
      return { reply: reviewLink === undefined ? wording.feedbackGood[language]() : wording.reviewRequest[language](reviewLink) };
    }
    if (pending?.kind === 'feedback_comment' && answer?.kind === 'comment') {
      await tools.use('saveFeedbackComment', { feedbackId: pending.feedbackId, comment: answer.text });
      return { reply: wording.feedbackNoted[language]() };
    }
    return undefined;
  },
};
