import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { enforceRateLimit } from "@/lib/rate-limit.functions";
import { useAuth } from "@/lib/auth";
import { RedirectOnce } from "@/components/redirect-once";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Bike } from "lucide-react";
import bikesHero from "@/assets/bikes-hero.png.asset.json";

export const Route = createFileRoute("/auth")({ component: AuthPage });

function AuthPage() {
  const nav = useNavigate();
  const { user, loading } = useAuth();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const checkLimit = useServerFn(enforceRateLimit);

  if (!loading && user) return <RedirectOnce to="/" />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const action = mode === "signup" ? "auth.signup" : "auth.login";
      try {
        await checkLimit({ data: { action, identifier: email.toLowerCase() } });
      } catch (err) {
        // Block only on a real 429; network/server hiccups must not lock users out.
        if (err instanceof Response && err.status === 429) {
          toast.error("Слишком много попыток. Попробуйте позже.");
          return;
        }
      }
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: name }, emailRedirectTo: `${window.location.origin}/` },
        });
        if (error) {
          // Generic message — do not reveal whether the email is already taken,
          // whether the password was weak, or any other internal detail.
          toast.error("Не удалось создать аккаунт. Проверьте данные и попробуйте снова.");
          return;
        }
        toast.success("Аккаунт создан");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          // Single generic message for any sign-in failure — prevents user
          // enumeration (no "email not found" vs "wrong password" leak).
          toast.error("Неверный email или пароль");
          return;
        }
      }
      nav({ to: "/" });
    } catch {
      toast.error("Произошла ошибка. Попробуйте снова.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      <div className="relative hidden lg:flex flex-col overflow-hidden bg-primary p-10 justify-between">
        <div className="space-y-2">
          <h1 className="text-6xl font-extrabold tracking-tight text-primary-foreground leading-none">
            ВЕЛДОС
          </h1>
          <p className="text-lg font-semibold uppercase tracking-[0.2em] text-primary-foreground/90">
            Аренда и Ремонт электровелосипедов
          </p>
        </div>
        <div className="flex-1 flex items-center justify-center py-10">
          <img
            src={bikesHero.url}
            alt="Парк электровелосипедов Велдос"
            className="rounded-3xl shadow-2xl max-h-[60vh] w-full object-cover border-4 border-primary-foreground/10"
          />
        </div>
      </div>
      <div className="flex items-center justify-center p-6">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>{mode === "login" ? "Вход" : "Регистрация"}</CardTitle>
            <CardDescription>
              {mode === "login"
                ? "Войдите в систему"
                : "Первый зарегистрированный аккаунт становится владельцем"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="space-y-4">
              {mode === "signup" && (
                <div className="space-y-2">
                  <Label htmlFor="name">Имя</Label>
                  <Input
                    id="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Пароль</Label>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                />
              </div>
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? "..." : mode === "login" ? "Войти" : "Создать аккаунт"}
              </Button>
              <button
                type="button"
                onClick={() => setMode(mode === "login" ? "signup" : "login")}
                className="text-sm text-muted-foreground hover:text-foreground w-full text-center"
              >
                {mode === "login" ? "Нет аккаунта? Зарегистрироваться" : "Уже есть аккаунт? Войти"}
              </button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
