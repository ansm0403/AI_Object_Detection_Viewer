package viewer.replay.socket;

import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.HandshakeInterceptor;

/**
 * Registers the WebSocket endpoint at {@code /replay} and decides who may connect.
 *
 * <p>In NestJS terms: the options you would pass to {@code @WebSocketGateway({ path, cors })}, plus
 * a guard that runs before the connection is accepted.
 *
 * <ul>
 *   <li>Only pages from {@code replay.allowed-origins} may connect (a browser sends the page's
 *       origin with the WebSocket request). The default allows the app on this machine.
 *   <li>At most {@code replay.max-connections} connections at once. Each can ask for about 4 MB a
 *       second and this is a one-user tool, so more than that is a page gone wrong: the request is
 *       answered with 503 before the WebSocket is opened.
 * </ul>
 */
@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {

  private static final Logger log = LoggerFactory.getLogger(WebSocketConfig.class);

  private final ReplaySocketHandler handler;
  private final String[] allowedOrigins;
  private final int maxConnections;

  public WebSocketConfig(
      ReplaySocketHandler handler,
      @Value("${replay.allowed-origins}") String[] allowedOrigins,
      @Value("${replay.max-connections}") int maxConnections) {
    this.handler = handler;
    this.allowedOrigins = allowedOrigins;
    this.maxConnections = maxConnections;
  }

  @Override
  public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
    registry
        .addHandler(handler, "/replay")
        .setAllowedOriginPatterns(allowedOrigins)
        .addInterceptors(new ConnectionLimit());
  }

  private final class ConnectionLimit implements HandshakeInterceptor {

    @Override
    public boolean beforeHandshake(
        ServerHttpRequest request,
        ServerHttpResponse response,
        WebSocketHandler wsHandler,
        Map<String, Object> attributes) {
      if (handler.connectionCount() >= maxConnections) {
        log.warn("Refusing a connection: {} are already open", handler.connectionCount());
        response.setStatusCode(HttpStatus.SERVICE_UNAVAILABLE);
        return false;
      }
      return true;
    }

    @Override
    public void afterHandshake(
        ServerHttpRequest request,
        ServerHttpResponse response,
        WebSocketHandler wsHandler,
        Exception exception) {
      // Nothing to do.
    }
  }
}
