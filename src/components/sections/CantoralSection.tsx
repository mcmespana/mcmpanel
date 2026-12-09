import { lazy, Suspense } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ExternalLink, KeyRound, Loader2, ShieldCheck, Snowflake } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const NavidadSection = lazy(() => import('./NavidadSection').then((m) => ({ default: m.NavidadSection })));
const CantoralAdminCodesSection = lazy(() =>
  import('./CantoralAdminCodesSection').then((m) => ({ default: m.CantoralAdminCodesSection })),
);
const CantoralReviewPanel = lazy(() =>
  import('./CantoralReviewPanel').then((m) => ({ default: m.CantoralReviewPanel })),
);

/** Donde se editan de verdad las canciones (el servidor del cantoral). */
export const CANTORAL_ADMIN_URL = 'https://cantoral.tarpon-atria.ts.net/';

type TabId = 'navidad' | 'contrasenas' | 'revision';
const TABS: TabId[] = ['navidad', 'contrasenas', 'revision'];

/** `/cantoral/<pestaña>`, y los enlaces viejos `/cantoral-navidad`, `/cantoral-contrasenas`. */
function tabFromPath(pathname: string): TabId {
  const parts = pathname.replace(/^\/+/, '').split('/');
  const legacy = parts[0]?.replace(/^cantoral-/, '');
  const candidate = parts[0] === 'cantoral' ? parts[1] : legacy;
  return TABS.includes(candidate as TabId) ? (candidate as TabId) : 'navidad';
}

interface CantoralSectionProps {
  /** `songs` entero tal y como lo trae `JSONManager` (con `data`, `packs`, `cantoralConfig`…). */
  songs: unknown;
}

/**
 * **Cantoral**: todo lo de MCM Cantoral en un sitio. Las canciones ya no se
 * editan aquí (las publica el servidor del cantoral, que pisa `songs/data`):
 * la cabecera lleva allí. Debajo, una pestaña por ajuste; cada una escribe
 * granular en su nodo, nunca por el guardado de nodo completo.
 */
export function CantoralSection({ songs }: CantoralSectionProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const tab = tabFromPath(location.pathname);

  return (
    <div className="p-4 sm:p-6 space-y-4 sm:space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold">Cantoral</h2>
          <p className="text-sm text-muted-foreground">
            Ajustes de la app MCM Cantoral. Las canciones se editan en el gestor del cantoral.
          </p>
        </div>
        <Button asChild variant="outline" className="shrink-0">
          <a href={CANTORAL_ADMIN_URL} target="_blank" rel="noopener noreferrer">
            Editar canciones <ExternalLink className="ml-2 h-4 w-4" />
          </a>
        </Button>
      </div>

      <Tabs value={tab} onValueChange={(v) => navigate(`/cantoral/${v}`, { replace: true })}>
        <TabsList>
          <TabsTrigger value="navidad" className="gap-1.5">
            <Snowflake className="h-3.5 w-3.5" /> Navidad
          </TabsTrigger>
          <TabsTrigger value="contrasenas" className="gap-1.5">
            <KeyRound className="h-3.5 w-3.5" /> Contraseñas
          </TabsTrigger>
          <TabsTrigger value="revision" className="gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" /> Revisión
          </TabsTrigger>
        </TabsList>
        <Suspense
          fallback={
            <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Cargando…
            </p>
          }
        >
          <TabsContent value="navidad" className="mt-4">
            <NavidadSection songs={songs} />
          </TabsContent>
          <TabsContent value="contrasenas" className="mt-4">
            <CantoralAdminCodesSection />
          </TabsContent>
          <TabsContent value="revision" className="mt-4">
            <CantoralReviewPanel songs={songs} />
          </TabsContent>
        </Suspense>
      </Tabs>
    </div>
  );
}
