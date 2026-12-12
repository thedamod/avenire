import { runCloudRoute } from "~/server/applicationRuntime";
import { registerMobileDevice } from "~/server/mobilePush";
export const POST = (request: Request) => runCloudRoute(registerMobileDevice(request));
