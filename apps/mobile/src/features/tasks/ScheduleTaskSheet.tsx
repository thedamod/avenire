import type { ScreenProps } from "../../navigation";
import { Screen } from "../../ui/Screen";
import { TaskScheduleForm } from "./TaskScheduleForm";

export function ScheduleTaskSheet({ navigation, route }: ScreenProps<"ScheduleTask">) {
  return (
    <Screen edges={["left", "right", "bottom"]} style={{ backgroundColor: "#131313" }}>
      <TaskScheduleForm botId={route.params?.botId ?? "ava"} onClose={() => navigation.goBack()} />
    </Screen>
  );
}
