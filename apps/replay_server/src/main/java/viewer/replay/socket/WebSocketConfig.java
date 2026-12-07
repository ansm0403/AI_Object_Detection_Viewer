package viewer.replay.socket;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

/**
 * Registers the WebSocket endpoint at {@code /replay}.
 *
 * <p>In NestJS terms: the options you would pass to {@code @WebSocketGateway({ path, cors })}.
 *
 * <p>Only pages from {@code replay.allowed-origins} may connect (a browser sends the page's origin
 * with the WebSocket request). The default allows the app on this machine.
 */
@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {

  private final ReplaySocketHandler handler;
  private final String[] allowedOrigins;

  public WebSocketConfig(
      ReplaySocketHandler handler, @Value("${replay.allowed-origins}") String[] allowedOrigins) {
    this.handler = handler;
    this.allowedOrigins = allowedOrigins;
  }

  @Override
  public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
    registry.addHandler(handler, "/replay").setAllowedOriginPatterns(allowedOrigins);
  }
}
