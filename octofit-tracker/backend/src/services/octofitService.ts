import mongoose from 'mongoose';
import { Activity, Team, User, Workout } from '../models/index.js';

function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return input !== null && typeof input === 'object' && !Array.isArray(input);
}

function asRecord(input: unknown): Record<string, unknown> {
  if (!isRecord(input)) {
    throw httpError(400, 'Request body must be an object');
  }
  return input;
}

function requiredString(input: unknown, field: string): string {
  if (typeof input !== 'string' || input.trim().length === 0) {
    throw httpError(400, `${field} is required`);
  }
  return input.trim();
}

function objectId(input: unknown, field: string): string {
  if (typeof input !== 'string' || !mongoose.isObjectIdOrHexString(input)) {
    throw httpError(400, `${field} must be a valid ID`);
  }
  return input;
}

export async function listActivities() {
  return Activity.find().lean();
}

export async function createActivity(input: unknown) {
  const body = asRecord(input);
  const userId = objectId(body.userId, 'userId');
  const teamId = objectId(body.teamId, 'teamId');
  const type = requiredString(body.type, 'type');
  const minutes = body.minutes;
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) {
    throw httpError(400, 'minutes must be a positive number');
  }

  const [userExists, teamExists] = await Promise.all([
    User.exists({ _id: userId }),
    Team.exists({ _id: teamId }),
  ]);
  if (!userExists || !teamExists) {
    throw httpError(404, 'User or team not found');
  }

  return Activity.create({
    user: userId,
    team: teamId,
    type,
    minutes,
    points: minutes,
    occurredAt: new Date(),
  });
}

export async function listTeams() {
  return Team.find().lean();
}

export async function createTeam(input: unknown) {
  const body = asRecord(input);
  const name = requiredString(body.name, 'name');
  const mascot = requiredString(body.mascot, 'mascot');
  const rawMembers = body.members === undefined ? [] : body.members;
  if (!Array.isArray(rawMembers)) {
    throw httpError(400, 'members must be an array of user IDs');
  }

  const members = [...new Set(rawMembers.map((member) => objectId(member, 'member')))];
  if (members.length > 0) {
    const existingMembers = await User.countDocuments({ _id: { $in: members } });
    if (existingMembers !== members.length) {
      throw httpError(404, 'One or more team members were not found');
    }
  }

  return Team.create({ name, mascot, members });
}

export async function getLeaderboard() {
  const [teams, pointTotals] = await Promise.all([
    Team.find().select('name').lean(),
    Activity.aggregate<{ _id: mongoose.Types.ObjectId; totalPoints: number }>([
      { $group: { _id: '$team', totalPoints: { $sum: '$points' } } },
    ]),
  ]);
  const totalsByTeam = new Map(pointTotals.map(({ _id, totalPoints }) => [_id.toString(), totalPoints]));
  return teams
    .map((team) => ({ teamName: team.name, totalPoints: totalsByTeam.get(team._id.toString()) ?? 0 }))
    .sort((left, right) => right.totalPoints - left.totalPoints || left.teamName.localeCompare(right.teamName))
    .map((team, index) => ({ ...team, rank: index + 1 }));
}

export async function suggestWorkouts(userEmail: string) {
  const user = await User.findOne({ email: userEmail });
  if (!user) {
    throw httpError(404, 'User not found');
  }

  const [recentActivity, workouts] = await Promise.all([
    Activity.findOne({ user: user._id }).sort({ occurredAt: -1 }).lean(),
    Workout.find().lean(),
  ]);
  const activityType = recentActivity?.type.trim().toLowerCase();
  const recentFocus = activityType
    ? ({ run: 'endurance', walk: 'endurance', cycle: 'endurance', strength: 'strength' }[activityType] ?? activityType)
    : undefined;
  const availableFocuses = new Set(workouts.map(({ focus }) => focus.toLowerCase()));
  const preferredFocus = [user.fitnessGoal, recentFocus].find((focus) => focus && availableFocuses.has(focus.toLowerCase()));
  if (!preferredFocus) {
    return [];
  }

  const goalMatches = user.fitnessGoal.toLowerCase() === preferredFocus.toLowerCase();
  const activityMatches = recentFocus?.toLowerCase() === preferredFocus.toLowerCase();
  const reason = goalMatches && activityMatches
    ? `Recommended for your ${user.fitnessGoal} goal and recent ${recentActivity?.type} activity.`
    : goalMatches
      ? `Recommended to support your ${user.fitnessGoal} goal.`
      : `Recommended based on your recent ${recentActivity?.type} activity.`;

  return workouts
    .filter(({ focus }) => focus.toLowerCase() === preferredFocus.toLowerCase())
    .map((workout) => ({ ...workout, reason }));
}

export { User };
