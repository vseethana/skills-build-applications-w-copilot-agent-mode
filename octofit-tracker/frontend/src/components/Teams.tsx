import { useEffect, useState } from 'react';
import { getJson } from '../api/client.js';
import { CapabilityCard } from './CapabilityCard.js';

type Team = { _id?: string; name: string; mascot?: string; members?: Array<string | { name?: string }> };
type TeamResponse = { teams: Team[] };

export default function Teams() {
  const [teams, setTeams] = useState<Team[]>();
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void getJson<TeamResponse>('/api/teams')
      .then(({ teams: result }) => {
        if (!cancelled) setTeams(result);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <CapabilityCard title="Teams" description="Manage teams and members.">
      {error ? <p role="alert">Unable to load teams.</p> : teams === undefined ? <p role="status">Loading teams...</p> : teams.length === 0 ? <p>No teams yet.</p> : (
        <ul className="list-group">
          {teams.map((team, index) => (
            <li className="list-group-item" key={team._id ?? `${team.name}-${index}`}>
              <strong>{team.name}</strong>{team.mascot ? ` - ${team.mascot}` : ''}
              {team.members && team.members.length > 0 && <span> · Members: {team.members.map((member) => typeof member === 'string' ? member : member.name ?? 'Member').join(', ')}</span>}
            </li>
          ))}
        </ul>
      )}
    </CapabilityCard>
  );
}
