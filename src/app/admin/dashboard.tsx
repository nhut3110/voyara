"use client";
import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Database,
  LockKeyhole,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  Wallet,
  Layers,
  BrainCircuit,
  ImageIcon,
  Archive,
  UserRoundX,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import type { AdminMetrics } from "@/server/admin/metrics";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PinCodeInput } from "@/components/ui/pin-code-input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";

const number = (v: unknown) => Number(v ?? 0).toLocaleString("vi-VN");
const date = (v: unknown) =>
  v ? new Date(String(v)).toLocaleString("vi-VN") : "—";
const bytes = (v: unknown) =>
  `${(Number(v ?? 0) / 1048576).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} MB`;
const states: Record<string, string> = {
  queued: "Đang chờ",
  running: "Đang chạy",
  completed: "Hoàn tất",
  failed: "Thất bại",
  interrupted: "Gián đoạn",
  pending: "Chờ đồng bộ",
  acked: "Đã đồng bộ",
  dead_letter: "Cần xử lý",
  cancelled: "Đã hủy",
};
const actions: Record<string, string> = {
  access: "Truy cập quản trị",
  unlock: "Mở khóa quản trị",
  lock: "Khóa quản trị",
  user_ban: "Khóa tài khoản",
  user_unban: "Mở tài khoản",
};
const colors = [
  "var(--primary)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];
function Panel({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Card elevation="flat" className="min-w-0">
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
function Pager({
  page,
  total,
  size,
  onChange,
}: {
  page: number;
  total: number;
  size: number;
  onChange: (p: number) => void;
}) {
  return (
    <div className="mt-4 flex items-center justify-between gap-2 text-sm text-muted-foreground">
      <span>
        {number(total)} kết quả · Trang {page}
      </span>
      <div className="flex gap-1">
        <Button
          variant="outline"
          size="icon"
          aria-label="Trang trước"
          disabled={page === 1}
          onClick={() => onChange(page - 1)}
        >
          <ArrowLeft className="size-4" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label="Trang sau"
          disabled={page * size >= total}
          onClick={() => onChange(page + 1)}
        >
          <ArrowRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}
export function AdminDashboard() {
  const client = useQueryClient();
  const [unlocked, setUnlocked] = React.useState(false),
    [pin, setPin] = React.useState(""),
    [busy, setBusy] = React.useState(false),
    [error, setError] = React.useState("");
  const [search, setSearch] = React.useState(""),
    [debounced, setDebounced] = React.useState(""),
    [page, setPage] = React.useState(1),
    [logPage, setLogPage] = React.useState(1);
  const [target, setTarget] = React.useState<
      AdminMetrics["users"][number] | null
    >(null),
    [reason, setReason] = React.useState("");
  const erase = React.useCallback(() => {
    setUnlocked(false);
    setPin("");
    setTarget(null);
    client.removeQueries({ queryKey: ["admin-dashboard"] });
  }, [client]);
  React.useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);
  React.useEffect(
    () => () => {
      client.removeQueries({ queryKey: ["admin-dashboard"] });
    },
    [client],
  );
  React.useEffect(() => {
    if (!unlocked) return;
    const t = setTimeout(erase, 600000);
    return () => clearTimeout(t);
  }, [unlocked, erase]);
  const query = useQuery({
    queryKey: ["admin-dashboard", debounced, page, logPage],
    queryFn: ({ signal }) =>
      apiFetch<AdminMetrics>(
        `/api/v1/admin?search=${encodeURIComponent(debounced)}&page=${page}&logPage=${logPage}`,
        { signal },
      ),
    enabled: unlocked,
    staleTime: 15000,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: true,
  });
  React.useEffect(() => {
    if (
      !(query.error instanceof ClientApiError) ||
      ![401, 403, 404].includes(query.error.status)
    )
      return;
    const message = query.error.message;
    const t = setTimeout(() => {
      erase();
      setError(message);
    }, 0);
    return () => clearTimeout(t);
  }, [query.error, erase]);
  async function unlock(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await apiFetch("/api/v1/admin/unlock", { method: "POST", body: { pin } });
      setPin("");
      setUnlocked(true);
    } catch (e) {
      setPin("");
      setError(e instanceof Error ? e.message : "Không thể xác nhận.");
    } finally {
      setBusy(false);
    }
  }
  async function lock() {
    try {
      await apiFetch("/api/v1/admin/lock", { method: "POST" });
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Không thể khóa phiên server.",
      );
    } finally {
      erase();
    }
  }
  async function moderate(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    setBusy(true);
    try {
      await apiFetch(`/api/v1/admin/users/${target.id}/ban`, {
        method: "POST",
        body: { banned: !target.banned_at, reason },
      });
      setTarget(null);
      setReason("");
      await client.invalidateQueries({ queryKey: ["admin-dashboard"] });
      toast.success("Đã cập nhật tài khoản.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Không thể cập nhật.");
    } finally {
      setBusy(false);
    }
  }
  if (!unlocked)
    return (
      <main className="mx-auto flex min-h-[75dvh] max-w-md items-center px-4 py-12">
        <form onSubmit={unlock} className="w-full space-y-6">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-secondary">
            <ShieldCheck className="size-7 text-primary" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold">Quản trị Voyara</h1>
            <p className="text-sm text-muted-foreground">
              Nhập PIN của bạn để tiếp tục.
            </p>
          </div>
          <PinCodeInput
            aria-label="PIN quản trị 6 số"
            value={pin}
            onValueChange={setPin}
            autoFocus
            disabled={busy}
          />
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={busy || pin.length !== 6}>
            {busy ? "Đang xác nhận…" : "Mở dashboard"}
          </Button>
          <Link
            href="/account/security"
            prefetch
            className="block text-center text-sm text-muted-foreground underline"
          >
            Thiết lập hoặc khôi phục PIN
          </Link>
        </form>
      </main>
    );
  const d = query.data;
  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 pb-safe sm:px-6 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold">Tổng quan hệ thống</h1>
            <Badge variant="secondary">Super admin</Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {d
              ? `Cập nhật ${date(d.generated_at)} · UTC cho biểu đồ ngày`
              : "Đang tải số liệu…"}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            <RefreshCw
              className={`mr-2 size-4 ${query.isFetching ? "animate-spin motion-reduce:animate-none" : ""}`}
            />
            Làm mới
          </Button>
          <Button variant="outline" onClick={() => void lock()}>
            <LockKeyhole className="mr-2 size-4" />
            Khóa
          </Button>
        </div>
      </div>
      {query.error && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive"
        >
          {query.error.message}
        </p>
      )}
      {!d ? (
        <div
          role="status"
          aria-label="Đang tải số liệu"
          className="grid grid-cols-2 gap-4 lg:grid-cols-4"
        >
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-2xl" />
          ))}
        </div>
      ) : (
        <>
          <section
            aria-label="Chỉ số chính"
            className="grid grid-cols-2 gap-3 lg:grid-cols-4"
          >
            {[
              ["Người dùng", d.totals.users, Users],
              ["Hoạt động · 5 phút", d.totals.active, Activity],
              ["Hoạt động · 24 giờ", d.totals.active_day, Activity],
              ["Đã khóa", d.totals.banned, UserRoundX],
              ["Space đang dùng", d.totals.spaces, Layers],
              ["Đã lưu trữ", d.totals.archived, Archive],
              ["Khoản chi", d.totals.expenses, Wallet],
              ["Ảnh đính kèm", d.totals.attachments, ImageIcon],
            ].map(([label, value, Icon]) => {
              const Glyph = Icon as typeof Users;
              return (
                <Card key={String(label)} elevation="flat">
                  <CardContent className="space-y-3 p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs text-muted-foreground sm:text-sm">
                        {String(label)}
                      </span>
                      <Glyph className="size-4 shrink-0 text-primary" />
                    </div>
                    <p className="text-2xl font-semibold tabular-nums">
                      {number(value)}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </section>
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <Panel title="Hoạt động 14 ngày">
                <div
                  className="h-64 min-w-0"
                  role="img"
                  aria-label="Biểu đồ khoản chi, đăng ký và lượt AI theo ngày"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={d.activity}
                      margin={{ left: -20, right: 4, top: 8, bottom: 0 }}
                    >
                      <CartesianGrid vertical={false} stroke="var(--border)" />
                      <XAxis
                        dataKey="day"
                        tickFormatter={(v) => String(v).slice(5)}
                        tick={{ fontSize: 12 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 12 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          background: "var(--card)",
                          borderColor: "var(--border)",
                          borderRadius: 12,
                          color: "var(--foreground)",
                        }}
                      />
                      <Area
                        isAnimationActive={false}
                        type="monotone"
                        dataKey="expenses"
                        name="Khoản chi"
                        stroke="var(--primary)"
                        fill="var(--primary)"
                        fillOpacity={0.12}
                        strokeWidth={2}
                      />
                      <Area
                        isAnimationActive={false}
                        type="monotone"
                        dataKey="signups"
                        name="Đăng ký"
                        stroke="var(--chart-2)"
                        fillOpacity={0}
                        strokeWidth={2}
                      />
                      <Area
                        isAnimationActive={false}
                        type="monotone"
                        dataKey="ai_turns"
                        name="Lượt AI"
                        stroke="var(--chart-3)"
                        fillOpacity={0}
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                <details className="mt-3 text-sm">
                  <summary className="cursor-pointer text-muted-foreground">
                    Xem bảng số liệu
                  </summary>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Ngày</TableHead>
                          <TableHead>Đăng ký</TableHead>
                          <TableHead>Khoản chi</TableHead>
                          <TableHead>Space</TableHead>
                          <TableHead>AI</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {d.activity.map((r) => (
                          <TableRow key={r.day}>
                            <TableCell>{r.day}</TableCell>
                            <TableCell>{r.signups}</TableCell>
                            <TableCell>{r.expenses}</TableCell>
                            <TableCell>{r.spaces}</TableCell>
                            <TableCell>{r.ai_turns}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </details>
              </Panel>
            </div>
            <Panel title="AI · Trạng thái 3 ngày">
              {d.jobs.length ? (
                <>
                  <div
                    className="h-44"
                    role="img"
                    aria-label="Phân bố trạng thái AI"
                  >
                    <ResponsiveContainer>
                      <PieChart>
                        <Pie
                          isAnimationActive={false}
                          data={d.jobs}
                          dataKey="count"
                          nameKey="status"
                          innerRadius={48}
                          outerRadius={70}
                          paddingAngle={3}
                        >
                          {d.jobs.map((r, i) => (
                            <Cell
                              key={r.status}
                              fill={colors[i % colors.length]}
                            />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(value, name) => [
                            value,
                            states[String(name)] ?? name,
                          ]}
                          contentStyle={{
                            background: "var(--card)",
                            borderColor: "var(--border)",
                            borderRadius: 12,
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <ul className="space-y-3">
                    {d.jobs.map((r, i) => (
                      <li
                        key={r.status}
                        className="flex items-center justify-between gap-3 text-sm"
                      >
                        <span className="flex items-center gap-2">
                          <span
                            aria-hidden
                            className="size-2 rounded-full"
                            style={{ background: colors[i % colors.length] }}
                          />
                          {states[r.status]}
                        </span>
                        <span className="tabular-nums">
                          {r.count}
                          {r.average_seconds ? ` · ${r.average_seconds}s` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Chưa có lượt AI.
                </p>
              )}
            </Panel>
          </div>
          <Panel title="Tài khoản">
            <div className="mb-4 flex max-w-md items-center gap-2">
              <Search className="size-4 shrink-0 text-muted-foreground" />
              <Input
                aria-label="Tìm tài khoản"
                placeholder="Tìm email hoặc tên…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tài khoản</TableHead>
                    <TableHead>Trạng thái</TableHead>
                    <TableHead>Lần hoạt động</TableHead>
                    <TableHead>Đăng ký</TableHead>
                    <TableHead>Space / Chi</TableHead>
                    <TableHead className="text-right">Thao tác</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.users.map((u) => (
                    <TableRow key={u.id}>
                      <TableCell>
                        <p className="font-medium">
                          {u.display_name || "Chưa đặt tên"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {u.email}
                        </p>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={u.banned_at ? "destructive" : "secondary"}
                        >
                          {u.super_admin
                            ? "Super admin"
                            : u.banned_at
                              ? "Đã khóa"
                              : u.last_seen_at &&
                                  new Date(d.generated_at).getTime() -
                                    new Date(u.last_seen_at).getTime() <
                                    300000
                                ? "Vừa hoạt động"
                                : "Thành viên"}
                        </Badge>
                        {u.banned_at && (
                          <p className="mt-1 max-w-48 break-words text-xs text-muted-foreground">
                            {u.reason}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs">
                        {date(u.last_seen_at ?? u.last_sign_in_at)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs">
                        {date(u.created_at)}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {u.spaces} / {u.expenses}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          disabled={u.super_admin}
                          onClick={() => {
                            setTarget(u);
                            setReason("");
                          }}
                        >
                          {u.banned_at ? "Mở khóa" : "Khóa"}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {!d.users.length && (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="py-8 text-center text-muted-foreground"
                      >
                        Không có tài khoản phù hợp.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
            <Pager
              page={page}
              total={d.user_total}
              size={20}
              onChange={setPage}
            />
          </Panel>
          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="AI · Mức sử dụng 14 ngày">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Ngày / Nguồn</TableHead>
                      <TableHead>Lượt</TableHead>
                      <TableHead>Token</TableHead>
                      <TableHead>Đang giữ</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.usage.map((r) => (
                      <TableRow key={r.day + r.source}>
                        <TableCell className="whitespace-nowrap">
                          {r.day}
                          <p className="text-xs text-muted-foreground">
                            {r.source === "platform_default"
                              ? "Mặc định"
                              : "Provider riêng"}
                          </p>
                        </TableCell>
                        <TableCell>{number(r.turns)}</TableCell>
                        <TableCell>{number(r.tokens)}</TableCell>
                        <TableCell>
                          {number(r.reserved)} · {r.in_flight} lượt
                        </TableCell>
                      </TableRow>
                    ))}
                    {!d.usage.length && (
                      <TableRow>
                        <TableCell colSpan={4}>Chưa có dữ liệu.</TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </Panel>
            <Panel title="Hạ tầng & đồng bộ">
              <div className="mb-5 grid grid-cols-2 gap-4">
                <div>
                  <Database className="mb-2 size-5 text-primary" />
                  <p className="text-xl font-semibold">
                    {bytes(d.database.bytes)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Dung lượng database
                  </p>
                </div>
                <div>
                  <BrainCircuit className="mb-2 size-5 text-primary" />
                  <p className="text-xl font-semibold">
                    {d.database.connections}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Kết nối DB · {d.database.active_connections} active
                  </p>
                </div>
              </div>
              <div className="space-y-3 text-sm">
                {d.worker.map((w) => (
                  <div
                    key={w.id}
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <span>Worker AI</span>
                    <Badge
                      variant={
                        w.age_seconds < 180 ? "secondary" : "destructive"
                      }
                    >
                      {w.age_seconds < 180 ? "Hoạt động" : "Mất heartbeat"}
                    </Badge>
                    <span className="w-full text-xs text-muted-foreground">
                      Heartbeat: {date(w.heartbeat_at)}
                    </span>
                  </div>
                ))}
                {!d.worker.length && (
                  <p className="text-muted-foreground">
                    Worker chưa gửi heartbeat.
                  </p>
                )}
                {d.sheets.map((s) => (
                  <div key={s.status} className="flex justify-between gap-2">
                    <span>Sheets · {states[s.status]}</span>
                    <span className="tabular-nums">{number(s.count)}</span>
                  </div>
                ))}
              </div>
            </Panel>
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Các bảng lớn nhất">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Bảng</TableHead>
                      <TableHead>Dung lượng</TableHead>
                      <TableHead>Dòng ước tính</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.storage.map((r) => (
                      <TableRow key={r.schemaname + r.relname}>
                        <TableCell className="text-xs">
                          {r.schemaname}.{r.relname}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {bytes(r.bytes)}
                        </TableCell>
                        <TableCell>{number(r.estimated_rows)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Panel>
            <Panel title="Sự kiện cần chú ý · 3 ngày">
              <div className="space-y-3">
                {d.errors.map((r) => (
                  <div
                    key={r.action + r.outcome}
                    className="flex items-center justify-between gap-3 text-sm"
                  >
                    <span className="min-w-0 break-words">
                      {r.action}
                      <span className="block text-xs text-muted-foreground">
                        {r.outcome}
                      </span>
                    </span>
                    <Badge variant="secondary">{r.count}</Badge>
                  </div>
                ))}
                {!d.errors.length && (
                  <p className="text-sm text-muted-foreground">
                    Chưa có sự kiện bất thường được ghi nhận.
                  </p>
                )}
              </div>
            </Panel>
          </div>
          <Panel title="Nhật ký quản trị · tự xóa sau 3 ngày">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Thời gian</TableHead>
                    <TableHead>Hành động</TableHead>
                    <TableHead>Kết quả</TableHead>
                    <TableHead>Người thực hiện / Đối tượng</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.logs.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="whitespace-nowrap text-xs">
                        {date(l.created_at)}
                      </TableCell>
                      <TableCell>{actions[l.action] ?? l.action}</TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            l.outcome === "success"
                              ? "secondary"
                              : "destructive"
                          }
                        >
                          {l.outcome === "success" ? "Thành công" : "Từ chối"}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        <span className="block">{l.actor_id}</span>
                        {l.target_id && (
                          <span className="block text-muted-foreground">
                            → {l.target_id}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <Pager
              page={logPage}
              total={d.log_total}
              size={30}
              onChange={setLogPage}
            />
          </Panel>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Hoạt động = tài khoản có request được xác thực trong 5 phút gần
            nhất, không phải số socket đang mở. Số liệu hạ tầng chỉ phản ánh
            database và worker mà ứng dụng truy cập được; không bao gồm CPU/RAM
            hay hóa đơn của nhà cung cấp. Không hiển thị secret hoặc nội dung
            riêng tư.
          </p>
        </>
      )}
      <Dialog
        open={!!target}
        onOpenChange={(open) => {
          if (!open && !busy) setTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {target?.banned_at ? "Mở khóa tài khoản" : "Khóa tài khoản"}
            </DialogTitle>
            <DialogDescription>{target?.email}</DialogDescription>
          </DialogHeader>
          <form onSubmit={moderate} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="ban-reason">
                Lý do <span className="text-destructive">*</span>
              </Label>
              <Input
                id="ban-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                minLength={3}
                maxLength={200}
                required
              />
            </div>
            <p className="text-sm text-muted-foreground">
              {target?.banned_at
                ? "Người dùng cần đăng nhập lại sau khi mở khóa."
                : "Các phiên sẽ bị thu hồi. Người dùng không thể truy cập space hoặc dữ liệu."}
            </p>
            <Button
              variant={target?.banned_at ? "default" : "destructive"}
              type="submit"
              className="w-full"
              disabled={busy || reason.trim().length < 3}
            >
              {busy ? "Đang xử lý…" : "Tiếp tục & xác nhận PIN"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </main>
  );
}
