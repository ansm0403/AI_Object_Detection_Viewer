package viewer.replay.web;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Lets the app's page (another origin: localhost:3000, not localhost:9090) read {@code /api/**}.
 * The same origin list guards the WebSocket (see {@code WebSocketConfig}). Read-only: GET.
 *
 * <p>In NestJS terms: {@code app.enableCors({ origin, methods: ['GET'] })}.
 */
@Configuration
public class CorsConfig implements WebMvcConfigurer {

  private final String[] allowedOrigins;

  public CorsConfig(@Value("${replay.allowed-origins}") String[] allowedOrigins) {
    this.allowedOrigins = allowedOrigins;
  }

  @Override
  public void addCorsMappings(CorsRegistry registry) {
    registry.addMapping("/api/**").allowedOriginPatterns(allowedOrigins).allowedMethods("GET");
  }
}
