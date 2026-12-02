type AuthEventListener = () => void;

class AuthEventEmitter {
  private loginListeners: Set<AuthEventListener> = new Set();
  private logoutListeners: Set<AuthEventListener> = new Set();

  subscribeLogin(listener: AuthEventListener): () => void {
    this.loginListeners.add(listener);
    return () => {
      this.loginListeners.delete(listener);
    };
  }

  emitLogin(): void {
    this.loginListeners.forEach((listener) => {
      try {
        listener();
      } catch (err) {
        console.warn('Auth login listener error:', err);
      }
    });
  }

  subscribeLogout(listener: AuthEventListener): () => void {
    this.logoutListeners.add(listener);
    return () => {
      this.logoutListeners.delete(listener);
    };
  }

  emitLogout(): void {
    this.logoutListeners.forEach((listener) => {
      try {
        listener();
      } catch (err) {
        console.warn('Auth logout listener error:', err);
      }
    });
  }
}

export const AuthEvents = new AuthEventEmitter();
