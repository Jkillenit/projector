/**
 * Club newsletter subscribe (#216). A MOCK: nothing is sent anywhere. The confirm step shows what a real
 * subscribe would send (email, plus phone if set), and Confirm only saves the club id on this computer.
 */

export const MOCK_NOTE = "Demo: nothing is really sent. AL only remembers that you subscribed.";

export const isSubscribed = (profile, clubId) => (profile.subscriptions || []).includes(clubId);

/** The ConfirmSend action for one club, or null when the profile has no email yet. */
export function subscribeAction(club, profile) {
  if (!profile.email) return null;
  const payload = { email: profile.email };
  if (profile.phone) payload.phone = profile.phone;
  return { service: club.name, verb: "Subscribe", summary: [`Get ${club.name}'s newsletter.`, MOCK_NOTE], payload };
}

/** The subscriptions list after turning one club on or off. */
export const toggleSubscription = (profile, clubId, on) => {
  const rest = (profile.subscriptions || []).filter((id) => id !== clubId);
  return on ? [...rest, clubId] : rest;
};
