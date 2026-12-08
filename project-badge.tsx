import { experimental_Icon as Icon } from '@get-bb/plugin-sdk/app';
import type { ProjectAppearance } from './palette';

export type ProjectMap = Record<string, ProjectAppearance>;

export function projectName(projects: ProjectMap, key: string) {
 return projects[key]?.name || key;
}

function ProjectIcon({name}: {name: NonNullable<ProjectAppearance['icon']>}) {
 if (name !== 'Rocket' && name !== 'Server') return <Icon name={name} className="project-icon" />;
 return <svg className="project-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
  strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" focusable="false" aria-hidden="true">
  {name === 'Rocket' ? <>
   <path d="M7 13C9 7 15 3 21 3c0 6-4 12-10 14zM7 13l-4-1 3-4 4-1m1 10 1 4 4-3 1-5M7 17l-3 3" />
   <circle cx="16" cy="8" r="1.6" />
  </> : <>
   <rect x="3" y="3.5" width="18" height="7" rx="1.8" /><rect x="3" y="13.5" width="18" height="7" rx="1.8" />
   <path d="M7 7h1m4 0h5M7 17h1m4 0h5" />
  </>}
 </svg>;
}

export function ProjectBadge({projects, project}: {projects: ProjectMap; project: string}) {
 if (!project) return null;
 const appearance = projects[project];
 const icon = appearance?.icon || 'Folder';
 return <span className="tag project-badge">
  <span className="project-symbol" aria-hidden="true" style={{color: appearance?.emoji ? undefined : appearance?.iconColor}}>
   {appearance?.emoji || <ProjectIcon name={icon} />}
  </span>
  <span style={{color: appearance?.nameColor, fontWeight: appearance?.bold ? 800 : 400}}>
   {projectName(projects, project)}
  </span>
 </span>;
}
