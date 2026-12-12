import type { ScreenProps } from "../../navigation";
import { Screen } from "../../ui/Screen";
import { RoutineForm } from "./RoutineForm";

export function RoutineSheet({ navigation, route }: ScreenProps<"ScheduleTask">) {
  return (
    <Screen edges={["left", "right", "bottom"]} style={{ backgroundColor: "#131313" }}>
      <RoutineForm botId={route.params?.botId ?? "ava"} onClose={() => navigation.goBack()} />
    </Screen>
  );
}
