import { ExternalLink, Music, Smartphone, Users2, type LucideIcon } from 'lucide-react';

/** El editor del cantoral: ahí viven las canciones, los coros y sus ajustes. */
const CANTORAL_EDITOR_URL = 'https://cantoraladmin.movimientoconsolacion.com/';

const LINKS: { title: string; description: string; hash: string; icon: LucideIcon }[] = [
  {
    title: 'Canciones',
    description: 'Editar, crear y publicar',
    hash: '',
    icon: Music,
  },
  {
    title: 'Coros y playlists',
    description: 'Renombrar, cambiar fechas, borrar y recuperar',
    hash: '#/coros',
    icon: Users2,
  },
  {
    title: 'App MCM Cantoral',
    description: 'Navidad, contraseñas de edición y revisión de las tiendas',
    hash: '#/ajustes/app',
    icon: Smartphone,
  },
];

/**
 * **Cantoral**: solo enlaces. Todo lo del cantoral se gestiona en su editor,
 * que guarda en su base de datos y deja una copia en Firebase; el panel no
 * escribe nada de `songs`, `choirs` ni `_config/cantoral`.
 */
export function CantoralSection() {
  return (
    <div className="p-4 sm:p-6 space-y-4 sm:space-y-6 max-w-5xl mx-auto">
      <div>
        <h2 className="text-xl font-semibold">Cantoral</h2>
        <p className="text-sm text-muted-foreground">
          Todo lo del cantoral está en su editor. Se entra con el usuario del editor.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {LINKS.map(({ title, description, hash, icon: Icon }) => (
          <a
            key={title}
            href={`${CANTORAL_EDITOR_URL}${hash}`}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex flex-col items-start gap-2 rounded-xl border border-border/50 bg-card/50 p-4 transition-colors hover:border-primary/40 hover:bg-card"
          >
            <div className="flex w-full items-center justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon className="h-5 w-5" />
              </div>
              <ExternalLink className="h-4 w-4 text-muted-foreground group-hover:text-foreground" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold leading-tight">{title}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
            </div>
          </a>
        ))}
      </div>
    </div>
  );
}
