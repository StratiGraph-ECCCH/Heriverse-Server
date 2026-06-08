const createAuthController = ({ dbAdapter, constants }) => {
  const { TOKEN_ERROR, USER_NOT_FOUND } = constants;

  const setAuthCookies = (res, tokenData) => {
    res.cookie("access_token", tokenData.access_token, {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/",
    });

    res.cookie("refresh_token", tokenData.refresh_token, {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/",
    });
  };

  const requestToken = async (params) => {
    const tokenResponse = await fetch(process.env.TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params),
    });

    return tokenResponse.json();
  };

  const normalizeUserInfo = (userInfo) => {
    if (userInfo.user) {
      return userInfo;
    }

    return {
      user: {
        email: userInfo.email,
        name: userInfo.name,
        given_name: userInfo.given_name,
        family_name: userInfo.family_name,
        username: userInfo.preferred_username,
        sub: userInfo.sub,
        email_verified: userInfo.email_verified,
      },
    };
  };

  const userLogged = async (token, authServer, refreshToken, res, wapp) => {
    if (authServer !== "DIGILAB") return "ERROR";

    const tokenEndpoint = process.env.USER_INFO_ENDPOINT;
    let result = {};

    try {
      let response = await fetch(tokenEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Authorization: `Bearer ${token}`,
        },
      });

      console.log("🔑 USER INFO RESPONSE STATUS:", response.status);

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          const clientId = process.env[`CLIENT_ID_${wapp}`] || process.env.CLIENT_ID;
          const clientSecret =
            process.env[`CLIENT_SECRET_${wapp}`] || process.env.CLIENT_SECRET;

          const tokenData = await requestToken({
            grant_type: "refresh_token",
            refresh_token: refreshToken,
            client_id: clientId,
            client_secret: clientSecret,
          });

          if (!tokenData.access_token) {
            console.error("🔑 TOKEN REFRESH FAILED:", tokenData);
            return "TOKEN_ERROR";
          }

          setAuthCookies(res, tokenData);

          response = await fetch(tokenEndpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/x-www-form-urlencoded",
              Authorization: `Bearer ${tokenData.access_token}`,
            },
          });
        }

        if (!response.ok) return "TOKEN_ERROR";
      }

      let userInfo = await response.json();
      console.log("🔑 USER INFO:", userInfo);
      userInfo = normalizeUserInfo(userInfo);
      result = { active: true, ...userInfo };
    } catch (error) {
      console.error("🔑 ERRORE USER INFO:", error);
      return "ERROR";
    }

    if (!result?.active || !result.user?.email) {
      return "TOKEN_ERROR";
    }

    try {
      return await dbAdapter.findOrCreateUser(result.user);
    } catch (error) {
      console.error("Errore persistenza utente:", error);
      return "ERROR";
    }
  };

  const logoutHandler = (req, res) => {
    res.clearCookie("access_token", {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/",
    });
    res.clearCookie("refresh_token", {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/",
    });
    res.send("Logged out and cookie cleared.");
  };

  const refreshTokenHandler = async (req, res) => {
    const wapp = req.params.wapp;
    const token = req.cookies.refresh_token;

    try {
      const clientId = process.env[`CLIENT_ID_${wapp}`] || process.env.CLIENT_ID;
      const clientSecret =
        process.env[`CLIENT_SECRET_${wapp}`] || process.env.CLIENT_SECRET;

      const tokenData = await requestToken({
        grant_type: "refresh_token",
        refresh_token: token,
        client_id: clientId,
        client_secret: clientSecret,
      });

      if (!tokenData.access_token) {
        console.log("Access token non ricevuto Riga139");
        return res.status(400).json({ error: "Access token non ricevuto" });
      }

      setAuthCookies(res, tokenData);

      const user = await userLogged(
        tokenData.access_token,
        "DIGILAB",
        tokenData.refresh_token,
        res,
        wapp,
      );

      res.json({
        message: "Login e verifica completati",
        userinfo: user,
      });
    } catch (err) {
      console.error(err);
      res
        .status(500)
        .json({ error: "Errore nella comunicazione con il server OIDC" });
    }
  };

  const tokenHandler = async (req, res) => {
    const { code, redirectURI } = req.body;
    const wapp = req.params.wapp;

    try {
      const clientId = process.env[`CLIENT_ID_${wapp}`] || process.env.CLIENT_ID;
      const clientSecret =
        process.env[`CLIENT_SECRET_${wapp}`] || process.env.CLIENT_SECRET;

      const tokenData = await requestToken({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectURI,
        client_id: clientId,
        client_secret: clientSecret,
      });

      console.log("🔑 TOKEN DATA:", tokenData);
      if (!tokenData.access_token) {
        return res.status(400).json({ error: "Access token non ricevuto" });
      }

      setAuthCookies(res, tokenData);

      const user = await userLogged(
        tokenData.access_token,
        "DIGILAB",
        tokenData.refresh_token,
        res,
        wapp,
      );

      res.json({
        message: "Login e verifica completati",
        userinfo: user,
      });
    } catch (err) {
      console.error(err);
      res
        .status(500)
        .json({ error: "Errore nella comunicazione con il server OIDC" });
    }
  };

  const introspectHandler = async (req, res) => {
    console.log("🔍 Introspect request:");
    console.log("- Headers:", req.headers);
    console.log("- Cookies:", req.cookies);
    console.log("- Params:", req.params);

    const token =
      (req.cookies && req.cookies.access_token) ||
      req.headers.authorization?.replace("Bearer ", "") ||
      req.headers.token;
    const wapp = req.params.wapp;

    console.log("- Token found:", token ? "YES" : "NO");
    console.log("- Token value:", token);

    const authServer = req.headers.authserver;
    const response = await userLogged(
      token,
      authServer,
      req.cookies && req.cookies.refresh_token,
      res,
      wapp,
    );

    const payload = {
      active:
        response !== "ERROR" &&
        response !== TOKEN_ERROR &&
        response !== USER_NOT_FOUND,
    };

    res.send(payload);
  };

  return {
    userLogged,
    logoutHandler,
    refreshTokenHandler,
    tokenHandler,
    introspectHandler,
  };
};

module.exports = {
  createAuthController,
};
