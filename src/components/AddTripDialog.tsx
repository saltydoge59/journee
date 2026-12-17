import { useState } from "react";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { DateRange } from "react-day-picker";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { DatePickerWithRange } from "@/components/daterange/date-picker-with-range";
import { CoverPhotoPicker } from "@/components/ui/cover-photo-picker";

const formSchema = z.object({
  trip_name: z.string().min(1, { message: "Please fill in a trip name!" }),
  date_range: z.object({
    from: z.date({ required_error: "Please select a start date!" }),
    to: z.date({ required_error: "Please select an end date!" }),
  }),
});

export type NewTrip = z.infer<typeof formSchema> & { file: File | null };

interface AddTripDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingNames: string[];
  /** Resolves true once saved; the form is only cleared then, so a Retry reopens it prefilled. */
  onSubmit: (trip: NewTrip) => Promise<boolean>;
}

export default function AddTripDialog({ open, onOpenChange, existingNames, onSubmit }: AddTripDialogProps) {
  const [file, setFile] = useState<File | null>(null);
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: { trip_name: "", date_range: { from: undefined, to: undefined } },
  });

  function submit(values: z.infer<typeof formSchema>) {
    if (existingNames.includes(values.trip_name)) {
      form.setError("trip_name", { message: "You already have a trip with this name." });
      return;
    }
    onOpenChange(false);
    onSubmit({ ...values, file }).then((ok) => {
      if (ok) {
        form.reset();
        setFile(null);
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[90vw] max-w-md rounded-xl sm:rounded-xl">
        <DialogHeader>
          <DialogTitle className="font-serif-display italic">New Trip</DialogTitle>
          <DialogDescription>Name it, pick the dates, and optionally a cover.</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(submit)} className="space-y-6">
            <FormField
              control={form.control}
              name="trip_name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="font-mono-label text-xs uppercase text-muted-foreground">Trip Name</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g. Japan Family Trip" className="font-entry rounded-sm" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="date_range"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="font-mono-label text-xs uppercase text-muted-foreground">Trip Duration</FormLabel>
                  <FormControl>
                    <DatePickerWithRange
                      value={field.value}
                      onChangeAction={(value: DateRange | undefined) => field.onChange(value)}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="space-y-2">
              <span className="font-mono-label block text-xs uppercase text-muted-foreground">
                Trip Cover Picture (Optional)
              </span>
              <CoverPhotoPicker value={file} onChange={(files) => setFile(files[0] ?? null)} />
            </div>
            <Button
              type="submit"
              className="font-mono-label w-full rounded-sm bg-primary text-xs uppercase text-primary-foreground hover:brightness-95"
            >
              Add Trip
            </Button>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
