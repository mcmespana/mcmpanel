import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  Zap,
  Cloud,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ActiveSection, JSONData } from "./JSONManager";
import { SECTION_META, SECTION_ORDER, sectionHasData } from "@/lib/sections";

interface AppSidebarProps {
  activeSection: ActiveSection;
  onSectionChange: (section: ActiveSection) => void;
  jsonData: JSONData;
  firebaseConnected: boolean;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  dirty: boolean;
  appReviewMode: boolean;
  onToggleAppReviewMode: (next: boolean) => void;
  cantoralReviewMode: boolean;
  cantoralReviewBusy: boolean;
  onToggleCantoralReviewMode: (next: boolean) => void;
}

interface ReviewToggleProps {
  active: boolean;
  busy?: boolean;
  collapsed: boolean;
  label: string;
  hintOn: string;
  hintOff: string;
  onClick: () => void;
}

/** Interruptor de un modo revisión (MCM App o MCM Cantoral). */
function ReviewToggle({ active, busy, collapsed, label, hintOn, hintOff, onClick }: ReviewToggleProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      title={`${label}: ${active ? hintOn : hintOff}`}
      className={cn(
        "group flex items-center gap-2 w-full transition-colors disabled:opacity-60",
        collapsed ? "justify-center px-2 py-2" : "px-4 py-2",
        active ? "bg-warning/10 hover:bg-warning/15" : "bg-transparent hover:bg-muted/40",
      )}
    >
      {busy ? (
        <Loader2 className="w-4 h-4 animate-spin text-muted-foreground flex-shrink-0" />
      ) : active ? (
        <ShieldAlert className="w-4 h-4 text-warning flex-shrink-0 animate-pulse-subtle" />
      ) : (
        <ShieldCheck className="w-4 h-4 text-muted-foreground/60 group-hover:text-foreground flex-shrink-0" />
      )}
      {!collapsed && (
        <>
          <div className="flex-1 min-w-0 text-left">
            <p className={cn(
              "text-xs font-semibold leading-none",
              active ? "text-warning" : "text-muted-foreground group-hover:text-foreground",
            )}>
              {label}
            </p>
            <p className="text-[10px] text-muted-foreground/70 mt-0.5 leading-none truncate">
              {active ? hintOn : hintOff}
            </p>
          </div>
          <span
            className={cn(
              "flex-shrink-0 inline-flex h-5 w-9 items-center rounded-full transition-colors border",
              active ? "bg-warning border-warning" : "bg-muted border-border/60",
            )}
          >
            <span
              className={cn(
                "h-3.5 w-3.5 rounded-full bg-background shadow transition-transform",
                active ? "translate-x-[18px]" : "translate-x-[2px]",
              )}
            />
          </span>
        </>
      )}
    </button>
  );
}

// "Inicio" first, then the rest of the sections in their canonical order.
const menuItems = (['home', ...SECTION_ORDER] as ActiveSection[]).map((id) => ({
  id,
  title: SECTION_META[id].title,
  icon: SECTION_META[id].icon,
  description: SECTION_META[id].description,
}));

export function AppSidebar({
  activeSection,
  onSectionChange,
  jsonData,
  firebaseConnected,
  saveStatus,
  dirty,
  appReviewMode,
  onToggleAppReviewMode,
  cantoralReviewMode,
  cantoralReviewBusy,
  onToggleCantoralReviewMode,
}: AppSidebarProps) {
  const { isMobile, setOpenMobile, state } = useSidebar();
  const collapsed = state === "collapsed";

  const handleToggleReview = () => {
    if (!appReviewMode) {
      if (!confirm(
        '¿Activar la revisión de MCM App?\n\nSe ocultarán Cantoral y todas las secciones de Comunica en TODOS los perfiles. Los valores actuales se guardarán como backup para restaurarlos al desactivarlo.',
      )) return;
      onToggleAppReviewMode(true);
    } else {
      onToggleAppReviewMode(false);
    }
  };

  const handleToggleCantoralReview = () => {
    if (!cantoralReviewMode && !confirm(
      '¿Activar la revisión de MCM Cantoral?\n\nLa app MCM Cantoral solo enseñará las canciones con la etiqueta «consolacion», sin ningún aviso. MCM App no cambia.',
    )) return;
    onToggleCantoralReviewMode(!cantoralReviewMode);
  };

  const handleSectionChange = (section: ActiveSection) => {
    onSectionChange(section);
    if (isMobile) {
      setOpenMobile(false);
    }
  };

  const SaveIcon = () => {
    if (saveStatus === 'saving') return <Loader2 className="w-3 h-3 animate-spin text-primary" />;
    if (saveStatus === 'saved' && !dirty) return <CheckCircle2 className="w-3 h-3 text-success" />;
    if (saveStatus === 'error') return <AlertCircle className="w-3 h-3 text-destructive" />;
    if (dirty) return <Cloud className="w-3 h-3 text-warning animate-pulse" />;
    return <Cloud className="w-3 h-3 text-muted-foreground/50" />;
  };

  const saveLabel = () => {
    if (saveStatus === 'saving') return 'Guardando…';
    if (saveStatus === 'saved' && !dirty) return 'Guardado';
    if (saveStatus === 'error') return 'Error al guardar';
    if (dirty) return 'Cambios pendientes';
    return 'Sin cambios';
  };

  return (
    <Sidebar className="border-r border-border/40 bg-sidebar">
      {/* Logo / Header — tap to go to the home dashboard */}
      <button
        type="button"
        onClick={() => handleSectionChange('home')}
        className={cn(
          "flex items-center gap-2 px-4 py-4 border-b border-border/40 transition-colors hover:bg-muted/40 text-left",
          collapsed && "justify-center px-2"
        )}
      >
        <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-primary/15 flex items-center justify-center">
          <Zap className="w-4 h-4 text-primary" />
        </div>
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-foreground leading-none">MCM Panel</p>
            <p className="text-xs text-muted-foreground mt-0.5">MCM App Admin</p>
          </div>
        )}
      </button>

      {/* Interruptores rápidos: revisión de cada app en las tiendas */}
      <div className="border-b border-border/40 py-1">
        <ReviewToggle
          active={appReviewMode}
          collapsed={collapsed}
          label="Revisión · MCM App"
          hintOn="Cantoral y Comunica ocultos · toca para apagar"
          hintOff="Oculta Cantoral y Comunica"
          onClick={handleToggleReview}
        />
        <ReviewToggle
          active={cantoralReviewMode}
          busy={cantoralReviewBusy}
          collapsed={collapsed}
          label="Revisión · MCM Cantoral"
          hintOn="Solo canciones de la Consolación · toca para apagar"
          hintOff="Solo canciones de la Consolación"
          onClick={handleToggleCantoralReview}
        />
      </div>

      <SidebarContent className="px-2 py-3">
        <SidebarGroup className="p-0">
          {!collapsed && (
            <SidebarGroupLabel className="px-2 mb-2 text-xs font-medium text-muted-foreground/70 uppercase tracking-wider">
              Secciones
            </SidebarGroupLabel>
          )}
          <SidebarGroupContent>
            <SidebarMenu className="space-y-0.5">
              {menuItems.map((item) => {
                const isActive = activeSection === item.id;
                const hasData = sectionHasData(jsonData, item.id);

                return (
                  <SidebarMenuItem key={item.id}>
                    <SidebarMenuButton
                      onClick={() => handleSectionChange(item.id)}
                      tooltip={collapsed ? item.title : undefined}
                      className={cn(
                        "relative group w-full rounded-lg transition-all duration-150",
                        collapsed ? "justify-center px-2 py-2 h-10" : "px-3 py-2 h-auto min-h-10",
                        isActive
                          ? "bg-primary/12 text-primary"
                          : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                      )}
                    >
                      {/* Active left bar */}
                      {isActive && (
                        <div className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 rounded-r-full bg-primary" />
                      )}

                      <item.icon className={cn(
                        "flex-shrink-0 transition-colors",
                        collapsed ? "w-5 h-5" : "w-4 h-4",
                        isActive ? "text-primary" : "text-muted-foreground group-hover:text-foreground"
                      )} />

                      {!collapsed && (
                        <div className="flex-1 min-w-0 ml-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className={cn(
                              "text-sm font-medium leading-none",
                              isActive ? "text-primary" : ""
                            )}>
                              {item.title}
                            </span>
                            {item.id !== 'notifications' && item.id !== 'home' && item.id !== 'surveys' && item.id !== 'users' && (
                              <span className={cn(
                                "flex-shrink-0 w-1.5 h-1.5 rounded-full transition-colors",
                                hasData ? "bg-success/70" : "bg-muted-foreground/25"
                              )} />
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground/60 mt-0.5 leading-none truncate">
                            {item.description}
                          </p>
                        </div>
                      )}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      {/* Footer: connection + save status */}
      <SidebarFooter className="px-3 py-3 border-t border-border/40">
        {collapsed ? (
          <div className="flex flex-col items-center gap-2">
            <div className={cn(
              "w-2 h-2 rounded-full flex-shrink-0 transition-colors",
              firebaseConnected ? "bg-success animate-pulse-subtle" : "bg-destructive/70"
            )} />
            <SaveIcon />
          </div>
        ) : (
          <div className="space-y-1.5">
            {/* Firebase connection */}
            <div className="flex items-center gap-2 px-1">
              <div className={cn(
                "flex-shrink-0 w-1.5 h-1.5 rounded-full transition-all",
                firebaseConnected
                  ? "bg-success animate-pulse-subtle"
                  : "bg-destructive/70"
              )} />
              <span className="text-xs text-muted-foreground/60 truncate">
                {firebaseConnected ? "Firebase conectado" : "Sin conexión"}
              </span>
            </div>

            {/* Save status */}
            <div className="flex items-center gap-2 px-1">
              <SaveIcon />
              <span className={cn(
                "text-xs truncate",
                saveStatus === 'saving' ? "text-primary/70" :
                saveStatus === 'error' ? "text-destructive/70" :
                dirty ? "text-warning/70" :
                "text-muted-foreground/50"
              )}>
                {saveLabel()}
              </span>
            </div>
          </div>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}
