import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Info,
  KeyRound,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import { onValue, ref } from 'firebase/database';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { getDB } from '@/lib/firebase';
import { onRulesError } from '@/lib/firebaseRules';
import {
  ADMIN_CODES_PATH,
  MAX_ID_LENGTH,
  MIN_CODE_LENGTH,
  changeAdminCode,
  createAdminCode,
  deleteAdminCode,
  formatMadridDate,
  formatMadridDateTime,
  isExpired,
  madridEndOfDayMs,
  madridIsoDate,
  parseAdminCodes,
  setAdminCodeExpiry,
  slugify,
  validateCode,
  validateExpiryDate,
  validateId,
  type AdminCode,
} from '@/lib/cantoralAdminCodes';

const SECTION = 'Cantoral · Contraseñas';

/** Hora actual que se refresca cada minuto (para «vigente/caducada»). */
function useNow(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

type EditMode = { code: AdminCode; mode: 'expiry' | 'code' };

/**
 * Sección **Cantoral · Contraseñas**: las contraseñas con las que alguien se
 * hace administrador en la app MCM Cantoral (Ajustes → «Soy administrador») y
 * puede editar canciones. Lee `_config/cantoral/adminCodes` y escribe granular
 * (`src/lib/cantoralAdminCodes.ts`). Las huellas (`adminCodeHashes`) solo se
 * escriben: ni se leen ni se enseñan.
 */
export function CantoralAdminCodesSection() {
  const { toast } = useToast();
  const now = useNow();

  const [node, setNode] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    const unsub = onValue(
      ref(getDB(), ADMIN_CODES_PATH),
      (snap) => {
        setNode(snap.val());
        setLoading(false);
        setLoadError(false);
      },
      (err) => {
        onRulesError(ADMIN_CODES_PATH, SECTION)(err);
        setLoading(false);
        setLoadError(true);
      },
    );
    return () => unsub();
  }, []);

  const codes = useMemo(() => parseAdminCodes(node), [node]);
  const ids = useMemo(() => codes.map((c) => c.id), [codes]);

  // ─── Crear ────────────────────────────────────────────────────────────
  const [label, setLabel] = useState('');
  const [id, setId] = useState('');
  const [idTouched, setIdTouched] = useState(false);
  const [code, setCode] = useState('');
  const [expiry, setExpiry] = useState('');
  const [creating, setCreating] = useState(false);
  const [triedCreate, setTriedCreate] = useState(false);

  const effectiveId = idTouched ? id : slugify(label);
  const labelError = label.trim() ? null : 'Falta el nombre.';
  const idError = validateId(effectiveId, ids);
  const codeError = validateCode(code);
  const expiryError = validateExpiryDate(expiry, now);
  const canCreate = !labelError && !idError && !codeError && !expiryError;
  const todayMadrid = madridIsoDate(now);

  const resetCreate = () => {
    setLabel('');
    setId('');
    setIdTouched(false);
    setCode('');
    setExpiry('');
    setTriedCreate(false);
  };

  const create = async () => {
    setTriedCreate(true);
    if (!canCreate) return;
    setCreating(true);
    try {
      await createAdminCode(
        { id: effectiveId, label, code, expiryDate: expiry },
        ids,
      );
      toast({
        title: 'Contraseña creada',
        description: `«${label.trim()}» ya sirve en MCM Cantoral. No se puede volver a ver: compártela ahora con quien la necesite.`,
      });
      resetCreate();
    } catch (e) {
      toast({
        title: 'No se pudo crear',
        description: e instanceof Error ? e.message : String(e),
        variant: 'destructive',
      });
    } finally {
      setCreating(false);
    }
  };

  // ─── Editar ───────────────────────────────────────────────────────────
  const [editing, setEditing] = useState<EditMode | null>(null);
  const [editExpiry, setEditExpiry] = useState('');
  const [editNoExpiry, setEditNoExpiry] = useState(false);
  const [editCode, setEditCode] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const openEdit = (c: AdminCode, mode: EditMode['mode']) => {
    setEditing({ code: c, mode });
    setEditNoExpiry(c.expiresAt === null);
    setEditExpiry(c.expiresAt !== null ? madridIsoDate(c.expiresAt) : '');
    setEditCode('');
  };

  const editExpiryValue = editNoExpiry ? '' : editExpiry;
  const editExpiryError = editNoExpiry
    ? null
    : editExpiry
      ? validateExpiryDate(editExpiry, now)
      : 'Elige una fecha o marca «Sin caducidad».';
  const editCodeError = validateCode(editCode);

  const saveEdit = async () => {
    if (!editing) return;
    setSavingEdit(true);
    try {
      if (editing.mode === 'expiry') {
        await setAdminCodeExpiry(editing.code.id, editExpiryValue);
        toast({
          title: 'Caducidad guardada',
          description: editExpiryValue
            ? `«${editing.code.label}» caduca el ${formatMadridDate(
                madridEndOfDayMs(editExpiryValue) ?? Date.now(),
              )}.`
            : `«${editing.code.label}» ya no caduca.`,
        });
      } else {
        await changeAdminCode(editing.code.id, editCode);
        toast({
          title: 'Contraseña cambiada',
          description: `La anterior de «${editing.code.label}» ya no sirve para entrar. Quien ya entró sigue dentro.`,
        });
      }
      setEditing(null);
    } catch (e) {
      toast({
        title: 'No se pudo guardar',
        description: e instanceof Error ? e.message : String(e),
        variant: 'destructive',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  // ─── Borrar ───────────────────────────────────────────────────────────
  const [deleting, setDeleting] = useState<AdminCode | null>(null);
  const [busyDelete, setBusyDelete] = useState<string | null>(null);

  const confirmDelete = async () => {
    const target = deleting;
    setDeleting(null);
    if (!target) return;
    setBusyDelete(target.id);
    try {
      await deleteAdminCode(target.id);
      toast({
        title: 'Contraseña borrada',
        description: `Quienes entraron con «${target.label}» dejarán de ser administradores en menos de una hora.`,
      });
    } catch (e) {
      toast({
        title: 'No se pudo borrar',
        description: e instanceof Error ? e.message : String(e),
        variant: 'destructive',
      });
    } finally {
      setBusyDelete(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* ─── Qué es ───────────────────────────────────────────────────── */}
      <Alert className="border-primary/40 bg-primary/5">
        <Info className="h-4 w-4" />
        <AlertTitle>Contraseñas de edición de MCM Cantoral</AlertTitle>
        <AlertDescription className="space-y-2 text-sm">
          <p>
            Solo para la app <strong>MCM Cantoral</strong>, que no tiene login:
            quien escribe una de estas contraseñas en{' '}
            <strong>Ajustes → «Soy administrador»</strong> puede editar
            canciones. Da igual mayúsculas o minúsculas y los espacios de los
            extremos.
          </p>
          <p>
            <strong>Al caducar o borrar una contraseña</strong>, quienes
            entraron con ella dejan de ser administradores{' '}
            <strong>en menos de una hora</strong>. Cambiarla no echa a nadie:
            quien ya entró sigue dentro; para echarle, bórrala.
          </p>
          <p className="text-muted-foreground">
            El <strong>código para dirigir</strong> el evento (en «Cantoral ·
            Navidad») también hace administrador hasta el día siguiente al
            evento. Ese no se gestiona aquí.
          </p>
        </AlertDescription>
      </Alert>

      {/* ─── Lista ────────────────────────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="h-4 w-4" /> Contraseñas{' '}
            <span className="text-sm font-normal text-muted-foreground">
              · <code className="font-mono">{ADMIN_CODES_PATH}</code>
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Cargando…
            </p>
          ) : loadError ? (
            <p className="flex items-center gap-2 text-sm text-destructive">
              <AlertTriangle className="h-4 w-4" /> No se pudo leer{' '}
              <code className="font-mono">{ADMIN_CODES_PATH}</code>. Mira el aviso
              de reglas de Firebase.
            </p>
          ) : codes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No hay ninguna contraseña: nadie puede editar canciones desde la
              app (salvo con el código para dirigir del evento).
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nombre</TableHead>
                  <TableHead>Id</TableHead>
                  <TableHead>Caducidad</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Creada</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {codes.map((c) => {
                  const expired = isExpired(c, now);
                  return (
                    <TableRow key={c.id}>
                      <TableCell className="font-medium">{c.label}</TableCell>
                      <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                        {c.id}
                      </TableCell>
                      <TableCell className="text-sm">
                        {c.expiresAt !== null
                          ? `caduca el ${formatMadridDate(c.expiresAt)}`
                          : 'sin caducidad'}
                      </TableCell>
                      <TableCell>
                        {expired ? (
                          <Badge variant="destructive">caducada</Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="border-primary/50 text-primary"
                          >
                            vigente
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {c.createdAt !== null
                          ? formatMadridDateTime(c.createdAt)
                          : '—'}
                        {c.createdBy ? ` · ${c.createdBy}` : ''}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openEdit(c, 'expiry')}
                          >
                            <CalendarClock className="mr-1 h-4 w-4" /> Fecha
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openEdit(c, 'code')}
                          >
                            <KeyRound className="mr-1 h-4 w-4" /> Contraseña
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Borrar «${c.label}»`}
                            disabled={busyDelete === c.id}
                            onClick={() => setDeleting(c)}
                          >
                            {busyDelete === c.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="h-4 w-4 text-destructive" />
                            )}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* ─── Crear ────────────────────────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Plus className="h-4 w-4" /> Nueva contraseña
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
          >
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cac-label">Nombre</Label>
                <Input
                  id="cac-label"
                  placeholder="Coro Consolación Castellón"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  aria-invalid={triedCreate && !!labelError}
                />
                {triedCreate && labelError && (
                  <p className="text-xs text-destructive">{labelError}</p>
                )}
                <p className="text-xs text-muted-foreground">
                  Para saber de quién es. No sale en la app.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cac-id">Identificador</Label>
                <Input
                  id="cac-id"
                  className="font-mono"
                  placeholder="coro-castellon"
                  maxLength={MAX_ID_LENGTH}
                  value={effectiveId}
                  onChange={(e) => {
                    setIdTouched(true);
                    setId(e.target.value.toLowerCase());
                  }}
                  aria-invalid={(triedCreate || idTouched) && !!idError}
                />
                {(triedCreate || idTouched) && idError && (
                  <p className="text-xs text-destructive">{idError}</p>
                )}
                <p className="text-xs text-muted-foreground">
                  Sale del nombre; se puede cambiar. Minúsculas, números y «-».
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cac-code">Contraseña</Label>
                <Input
                  id="cac-code"
                  className="font-mono"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={`Mínimo ${MIN_CODE_LENGTH} caracteres`}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  aria-invalid={triedCreate && !!codeError}
                />
                {triedCreate && codeError && (
                  <p className="text-xs text-destructive">{codeError}</p>
                )}
                <p className="text-xs text-muted-foreground">
                  Solo se guarda su huella (SHA-256), nunca la contraseña: al
                  guardar ya no se puede volver a ver. Apúntala antes.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cac-expiry">Caduca (opcional)</Label>
                <Input
                  id="cac-expiry"
                  type="date"
                  min={todayMadrid}
                  value={expiry}
                  onChange={(e) => setExpiry(e.target.value)}
                  aria-invalid={!!expiryError}
                />
                {expiryError && (
                  <p className="text-xs text-destructive">{expiryError}</p>
                )}
                <p className="text-xs text-muted-foreground">
                  Sirve hasta el final de ese día (hora de Madrid). Vacío: no
                  caduca.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              {(label || code || expiry || idTouched) && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={creating}
                  onClick={resetCreate}
                >
                  Vaciar
                </Button>
              )}
              <Button
                type="submit"
                disabled={creating || (triedCreate && !canCreate)}
                className="gradient-primary"
              >
                {creating ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="mr-2 h-4 w-4" />
                )}
                Crear contraseña
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* ─── Diálogo de edición ───────────────────────────────────────── */}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const blocked =
                editing?.mode === 'expiry' ? !!editExpiryError : !!editCodeError;
              if (!blocked) void saveEdit();
            }}
          >
            <DialogHeader>
              <DialogTitle>
                {editing?.mode === 'expiry'
                  ? `Caducidad de «${editing?.code.label}»`
                  : `Cambiar la contraseña de «${editing?.code.label}»`}
              </DialogTitle>
              <DialogDescription>
                {editing?.mode === 'expiry' ? (
                  <>
                    Solo cambia <code className="font-mono">expiresAt</code>. Si
                    pones una fecha, quienes entraron con ella dejan de ser
                    administradores en menos de una hora después de que caduque.
                  </>
                ) : (
                  <>
                    La nueva sustituye a la anterior en el mismo id (
                    <code className="font-mono">{editing?.code.id}</code>).
                    Quien ya entró sigue dentro: para echarle, borra la
                    contraseña.
                  </>
                )}
              </DialogDescription>
            </DialogHeader>

            {editing?.mode === 'expiry' ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="cac-edit-noexpiry"
                    checked={editNoExpiry}
                    onCheckedChange={(v) => setEditNoExpiry(v === true)}
                  />
                  <Label htmlFor="cac-edit-noexpiry" className="cursor-pointer">
                    Sin caducidad
                  </Label>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cac-edit-expiry">Caduca el</Label>
                  <Input
                    id="cac-edit-expiry"
                    type="date"
                    min={todayMadrid}
                    disabled={editNoExpiry}
                    value={editExpiry}
                    onChange={(e) => setEditExpiry(e.target.value)}
                    aria-invalid={!!editExpiryError}
                  />
                  {editExpiryError && (
                    <p className="text-xs text-destructive">{editExpiryError}</p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Sirve hasta el final de ese día (hora de Madrid).
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="cac-edit-code">Contraseña nueva</Label>
                <Input
                  id="cac-edit-code"
                  className="font-mono"
                  autoComplete="off"
                  spellCheck={false}
                  autoFocus
                  placeholder={`Mínimo ${MIN_CODE_LENGTH} caracteres`}
                  value={editCode}
                  onChange={(e) => setEditCode(e.target.value)}
                  aria-invalid={!!editCode && !!editCodeError}
                />
                {editCode && editCodeError && (
                  <p className="text-xs text-destructive">{editCodeError}</p>
                )}
                <p className="text-xs text-muted-foreground">
                  No se podrá volver a ver: apúntala antes de guardar.
                </p>
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={savingEdit}
                onClick={() => setEditing(null)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={
                  savingEdit ||
                  (editing?.mode === 'expiry' ? !!editExpiryError : !!editCodeError)
                }
              >
                {savingEdit && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Guardar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ─── Confirmar borrado ────────────────────────────────────────── */}
      <AlertDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Borrar «{deleting?.label}»?</AlertDialogTitle>
            <AlertDialogDescription>
              Se borran <code className="font-mono">adminCodes/{deleting?.id}</code>{' '}
              y su huella. Nadie podrá volver a entrar con ella, y quienes ya
              entraron dejarán de ser administradores en menos de una hora. No
              se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => void confirmDelete()}
            >
              Borrar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
