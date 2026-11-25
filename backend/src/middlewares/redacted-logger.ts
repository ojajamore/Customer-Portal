type LogSink = (message: string) => void;

export const redactedLogger =
  (log: LogSink): any =>
  async (ctx: any, next: any) => {
    const start = Date.now();
    await next();
    const duration = Math.ceil(Date.now() - start);
    log(`${ctx.method} ${ctx.path} (${duration} ms) ${ctx.status}`);
  };

export default (): any =>
  redactedLogger((message: string) => strapi.log.http(message));
