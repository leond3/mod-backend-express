export function devLog(...message) {
    if (process.env.NODE_ENV === 'development') {
        console.log(message);
    }
}

export function prodLog(...message) {
    if (process.env.NODE_ENV === 'production') {
        console.log(message);
    }
}
