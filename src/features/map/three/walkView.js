// Pure: which view the walk opens in. Does not import three.

/** Follow the person, see the whole building, or read the steps with no 3D. */
export const VIEWS = ["follow", "building", "steps"];

/** The saved view; an old "Steps only" choice (walkStepsOnly) carries over; anything else starts in Follow. */
export const viewFrom = (saved, stepsOnly) => (VIEWS.includes(saved) ? saved : stepsOnly === true ? "steps" : "follow");
