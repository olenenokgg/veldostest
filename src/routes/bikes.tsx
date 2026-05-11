import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { bikeStatusLabel } from "@/lib/format";

export const Route = createFileRoute("/bikes")({ component: () => <AppShell><BikesPage /></AppShell> });

function BikesPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [model, setModel] = useState("");
  const [serial, setSerial] = useState("");

  const { data: bikes } = useQuery({
    queryKey: ["bikes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("bikes").select("*").order("model");
      if (error) throw error; return data;
    },
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = await supabase.from("bikes").insert({ model, serial_number: serial || null });
    if (error) return toast.error(error.message);
    setOpen(false); setModel(""); setSerial("");
    qc.invalidateQueries({ queryKey: ["bikes"] });
    toast.success("Добавлено");
  };

  const variant = (s: string) =>
    s === "available" ? "default" : s === "rented" ? "secondary" : s === "maintenance" ? "outline" : "destructive";

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold">Велосипеды</h1>
          <p className="text-muted-foreground mt-1">Парк электровелосипедов</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-1" /> Добавить</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Новый велосипед</DialogTitle></DialogHeader>
            <form onSubmit={submit} className="space-y-4">
              <div className="space-y-2"><Label>Модель</Label><Input value={model} onChange={(e) => setModel(e.target.value)} required /></div>
              <div className="space-y-2"><Label>Серийный номер</Label><Input value={serial} onChange={(e) => setSerial(e.target.value)} /></div>
              <Button type="submit" className="w-full">Сохранить</Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Модель</TableHead><TableHead>Серийный №</TableHead><TableHead>Статус</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {(bikes ?? []).map((b: any) => (
                <TableRow key={b.id}>
                  <TableCell className="font-medium">{b.model}</TableCell>
                  <TableCell className="text-muted-foreground">{b.serial_number ?? "—"}</TableCell>
                  <TableCell><Badge variant={variant(b.status) as any}>{bikeStatusLabel(b.status)}</Badge></TableCell>
                </TableRow>
              ))}
              {(bikes ?? []).length === 0 && <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground py-8">Парк пуст</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
