const responseMiddleware = (req, res, next) => {
    const originalSend = res.send;

    res.send = function (body) {
        try {
            // Prevent issues with already sent responses
            if (res._headerSent) {
                return originalSend.call(this, body);
            }

            // Check if the body is JSON and modify only if it is
            if (res.get('Content-Type') && res.get('Content-Type').includes('application/json')) {
                try {
                    const responseBody = JSON.parse(body);

                    // Add the 'status' and 'statusCode' fields
                    const statusCode = res.statusCode;
                    responseBody.success = statusCode >= 200 && statusCode < 300;
                    responseBody.statusCode = statusCode;

                    // Send the modified JSON response
                    return originalSend.call(this, JSON.stringify(responseBody));
                } catch (error) {
                    // ignore
                }
            }
        } catch (error) {
            // ignore
        }

        return originalSend.call(this, body);
    };

    next();
};

export default responseMiddleware;
