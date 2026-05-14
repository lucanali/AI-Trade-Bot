import { Loader2 } from "lucide-react";
import { cn } from "../../lib/utils";

type SpinnerProps = {
  className?: string;
};

export function Spinner({ className }: SpinnerProps) {
  return <Loader2 className={cn("ui-spinner", className)} aria-hidden />;
}
