package viewer.replay.socket;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Keeps WebSocket compression (permessage-deflate) off, by hiding the request header a browser
 * offers it with.
 *
 * <p>Every browser sends {@code Sec-WebSocket-Extensions: permessage-deflate} and the servlet
 * container accepts it unless told otherwise. For this stream that is a bad trade:
 *
 * <ul>
 *   <li>A sweep is about 200 KB of points already cut to 16-bit integers: deflate takes it to
 *       about 67 %. A photo is a JPEG: 100 %.
 *   <li>The container compresses a message in 8 KB pieces and writes each piece on its own, so one
 *       sweep became about 17 writes instead of one. Measured on the development machine: the
 *       sending thread then needs most of the 50 ms between two sweeps for one sweep, and as soon
 *       as the machine is a little slower (no turbo, another program busy) it falls behind and the
 *       outbound queue starts dropping — the browser received 0 to 5 sweeps a second instead of 20.
 *   <li>The browser has to inflate every message again before the worker sees it.
 * </ul>
 *
 * <p>The header is hidden for the whole application (the only WebSocket endpoint is
 * {@code /replay}). Without the offer nothing is negotiated, so the response carries no
 * {@code Sec-WebSocket-Extensions} and messages go out as they are.
 *
 * <p>In NestJS terms: an Express middleware that deletes one request header before the gateway
 * sees the upgrade request (with the {@code ws} adapter: {@code perMessageDeflate: false}).
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class NoCompressionFilter extends OncePerRequestFilter {

  static final String OFFER_HEADER = "Sec-WebSocket-Extensions";

  @Override
  protected boolean shouldNotFilter(HttpServletRequest request) {
    return request.getHeader(OFFER_HEADER) == null;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    chain.doFilter(new WithoutOffer(request), response);
  }

  /** The same request, minus the one header. Header names are case-insensitive. */
  private static final class WithoutOffer extends HttpServletRequestWrapper {

    WithoutOffer(HttpServletRequest request) {
      super(request);
    }

    @Override
    public String getHeader(String name) {
      return OFFER_HEADER.equalsIgnoreCase(name) ? null : super.getHeader(name);
    }

    @Override
    public Enumeration<String> getHeaders(String name) {
      return OFFER_HEADER.equalsIgnoreCase(name) ? Collections.emptyEnumeration() : super.getHeaders(name);
    }

    @Override
    public Enumeration<String> getHeaderNames() {
      List<String> names = Collections.list(super.getHeaderNames());
      names.removeIf(OFFER_HEADER::equalsIgnoreCase);
      return Collections.enumeration(names);
    }
  }
}
