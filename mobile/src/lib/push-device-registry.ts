type Dependencies = {
  readToken: () => Promise<string | null>;
  saveToken: (token: string) => Promise<void>;
  register: (accessToken: string, token: string) => Promise<unknown>;
  close: (accessToken: string, token: string | null, refreshToken?: string) => Promise<unknown>;
};

// Serializa registros y cierres en el mismo teléfono, incluso al cambiar de cuenta rápidamente.
export function createPushDeviceRegistry(dependencies: Dependencies) {
  let pending: Promise<unknown> = Promise.resolve();
  let stopPrevious = () => {};
  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = pending.then(task);
    pending = result.catch(() => undefined);
    return result;
  }
  return {
    open(accessToken: string) {
      stopPrevious();
      let active = true;
      const stop = () => { active = false; };
      stopPrevious = stop;
      return {
        stop,
        register(token: string) {
          return enqueue(async () => {
            if (!active) return;
            // Guardar antes de la petición permite desactivar incluso un registro con respuesta perdida.
            await dependencies.saveToken(token);
            if (active) await dependencies.register(accessToken, token);
          });
        },
        close(refreshToken?: string) {
          stop();
          return enqueue(async () => dependencies.close(accessToken, await dependencies.readToken(), refreshToken));
        },
      };
    },
  };
}
